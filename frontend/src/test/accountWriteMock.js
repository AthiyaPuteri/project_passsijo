import { delay, http, HttpResponse } from 'msw';
import { apiPath, errorResponse, jsonResponse } from '../mocks/http.js';

/**
 * A TEST-ONLY MSW mock of the non-trading writes of Batch 17a (watchlist create/add/remove, notification read/read-all, device list and revoke) plus GET /watchlists
 * and GET /me/devices. Nothing in the application imports this file, and the normal mock API (src/mocks/handlers) keeps its read-only watchlist handler.
 *
 * It follows the OpenAPI (backend/docs/openapi.yaml, read only): the status codes, the 409 codes of the watchlist, and the shapes of Watchlist, WatchlistItem, Notification and Device.
 * It has NO Idempotency-Key handling because these operations have none.
 *
 * TEST MECHANISMS, not API guarantees: `directive` (`seed`, `markCurrent`, 503, lost connection, made-then-lost, slow, made-then-slow, unreadable, answer for another resource), the illustrative ids, names and dates.
 */
export function createAccountWriteMock({ directive, watchlists = [], devices, notifications } = {}) {
  const state = {
    watchlists: structuredClone(watchlists),
    devices: structuredClone(devices ?? [
      { deviceId: 1, label: 'Laptop kantor', clientType: 'WEB', status: 'TRUSTED', current: true, pushRegistered: false, createdAt: '2026-12-01T01:00:00Z', lastSeenAt: '2026-12-17T01:00:00Z', trustedAt: '2026-12-01T01:00:00Z' },
      { deviceId: 2, label: 'Ponsel', clientType: 'MOBILE', status: 'TRUSTED', current: false, pushRegistered: false, createdAt: '2026-12-02T01:00:00Z', lastSeenAt: null, trustedAt: '2026-12-02T01:00:00Z' },
    ]),
    notifications: structuredClone(notifications ?? [
      { notificationId: 10, type: 'ORDER_FILLED', category: 'ORDER', title: 'Order terisi', body: 'Order 1 terisi.', deepLink: '/orders/1', readAt: null, createdAt: '2026-12-17T01:00:00Z' },
    ]),
    nextWatchlistId: 100,
  };
  const calls = []; // every request that reached the mock: { method, path, headers, body, index }
  const created = []; // changes the mock made (also when the answer was then lost)
  let writeIndex = 0;

  const watchlistBody = (list) => ({ watchlistId: list.watchlistId, name: list.name, createdAt: '2026-12-17T01:00:00Z', items: list.items });
  const record = async (request, params) => {
    const text = await request.clone().text();
    const call = { method: request.method, path: new URL(request.url).pathname.replace('/api/v1', ''), headers: Object.fromEntries(request.headers.entries()), body: text === '' ? undefined : JSON.parse(text), params, index: calls.length };
    calls.push(call);
    return call;
  };
  const step = async (call, make) => {
    const index = writeIndex;
    writeIndex += 1;
    const d = directive?.({ ...call, writeIndex: index });
    if (d?.delayMs) await delay(d.delayMs);
    if (d?.seed) state.watchlists.push(structuredClone(d.seed)); // another tab made a list in the meantime
    if (d?.refuse) return errorResponse({ status: d.refuse.status, code: d.refuse.code ?? 'SERVICE_UNAVAILABLE', message: 'Refused by the test directive.' });
    if (d?.networkError) return HttpResponse.error();
    const response = make(d);
    if (d?.lateAnswerMs) await delay(d.lateAnswerMs); // the change IS made, the answer is slow
    if (d?.createThenNetworkError) return HttpResponse.error();
    if (d?.unreadable) return new HttpResponse('<html>gateway</html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    return response;
  };

  const handlers = [
    http.get(apiPath('/watchlists'), async ({ request }) => {
      await record(request);
      return jsonResponse({ data: structuredClone(state.watchlists).map(watchlistBody) });
    }),
    http.get(apiPath('/me/devices'), async ({ request }) => {
      await record(request);
      return jsonResponse({ data: structuredClone(state.devices) });
    }),
    http.post(apiPath('/watchlists'), async ({ request }) => {
      const call = await record(request);
      return step(call, (d) => {
        if (state.watchlists.some((list) => list.name === call.body.name)) return errorResponse({ status: 409, code: 'WATCHLIST_NAME_TAKEN', message: 'Name taken.' });
        if (state.watchlists.length >= 10) return errorResponse({ status: 409, code: 'WATCHLIST_LIMIT_REACHED', message: 'Limit.' });
        const list = { watchlistId: state.nextWatchlistId, name: call.body.name, items: [] };
        state.nextWatchlistId += 1;
        state.watchlists.push(list);
        created.push({ kind: 'watchlist', watchlistId: list.watchlistId });
        return jsonResponse(d?.otherResource ? { ...watchlistBody(list), name: 'Daftar lain' } : watchlistBody(list), { status: 201 });
      });
    }),
    http.post(apiPath('/watchlists/:id/items'), async ({ request, params }) => {
      const call = await record(request, params);
      return step(call, (d) => {
        const list = state.watchlists.find((entry) => String(entry.watchlistId) === params.id);
        if (!list) return errorResponse({ status: 404, code: 'WATCHLIST_NOT_FOUND', message: 'No such list.' });
        const there = list.items.some((item) => item.instrumentId === call.body.instrumentId);
        if (!there) list.items.push({ instrumentId: call.body.instrumentId, symbol: 'DEMO', name: 'Demo', status: 'ACTIVE', sortOrder: list.items.length, addedAt: '2026-12-17T01:00:00Z', quote: null });
        created.push({ kind: 'item', watchlistId: list.watchlistId, instrumentId: call.body.instrumentId });
        const body = { instrumentId: d?.otherResource ? call.body.instrumentId + 1 : call.body.instrumentId, symbol: 'DEMO', name: 'Demo', status: 'ACTIVE', sortOrder: 0, addedAt: '2026-12-17T01:00:00Z', quote: null };
        return jsonResponse(body, { status: there ? 200 : 201 });
      });
    }),
    http.delete(apiPath('/watchlists/:id/items/:instrumentId'), async ({ request, params }) => {
      const call = await record(request, params);
      return step(call, (d) => {
        const list = state.watchlists.find((entry) => String(entry.watchlistId) === params.id);
        if (!list) return errorResponse({ status: 404, code: 'WATCHLIST_NOT_FOUND', message: 'No such list.' });
        list.items = list.items.filter((item) => String(item.instrumentId) !== params.instrumentId);
        return d?.otherResource ? jsonResponse({ unexpected: true }, { status: 200 }) : new HttpResponse(null, { status: 204 });
      });
    }),
    http.post(apiPath('/notifications/read-all'), async ({ request }) => {
      const call = await record(request);
      return step(call, () => {
        const unread = state.notifications.filter((n) => n.readAt === null);
        unread.forEach((n) => { n.readAt = '2026-12-17T02:00:00Z'; });
        return jsonResponse({ updated: unread.length });
      });
    }),
    http.post(apiPath('/notifications/:id/read'), async ({ request, params }) => {
      const call = await record(request, params);
      return step(call, (d) => {
        const item = state.notifications.find((n) => String(n.notificationId) === params.id);
        if (!item) return errorResponse({ status: 404, code: 'NOTIFICATION_NOT_FOUND', message: 'No such notification.' });
        item.readAt ??= '2026-12-17T02:00:00Z';
        return jsonResponse(d?.otherResource ? { ...item, notificationId: item.notificationId + 1 } : item);
      });
    }),
    http.post(apiPath('/me/devices/:id/revoke'), async ({ request, params }) => {
      const call = await record(request, params);
      return step(call, (d) => {
        const device = state.devices.find((entry) => String(entry.deviceId) === params.id);
        if (!device) return errorResponse({ status: 404, code: 'DEVICE_NOT_FOUND', message: 'No such device.' });
        if (d?.markCurrent) device.current = true; // the server says it was this session's device after all
        state.devices = state.devices.filter((entry) => entry !== device);
        created.push({ kind: 'revoke', deviceId: device.deviceId });
        return jsonResponse({ deviceId: d?.otherResource ? device.deviceId + 1 : device.deviceId, status: 'REVOKED', sessionsEnded: 1, currentSessionEnded: Boolean(device.current) });
      });
    }),
  ];

  return { handlers, state, calls, created, writes: () => calls.filter((call) => call.method !== 'GET') };
}
