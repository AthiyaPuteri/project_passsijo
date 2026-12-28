// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { apiPath } from '../mocks/http.js';
import { server } from '../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { createAccountWriteMock } from '../test/accountWriteMock.js';
import { setupMockServer } from '../test/mockServer.js';
import { AppError, ERROR_CODES } from './appError.js';
import { createAccountWriteTransport } from './accountWriteTransport.js';
import { createAuthTransport } from './authTransport.js';
import { readAuthSnapshot } from './authTransportSetup.js';
import { createHttpClient } from './httpClient.js';

/**
 * The non-trading write transport on the REAL HTTP client and the REAL auth transport, against the isolated MSW mock of src/test/accountWriteMock.js (follows the
 * OpenAPI; its directives are TEST MECHANISMS). Nothing here touches a backend.
 */
setupMockServer();

const settle = (promise) => promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
const generation = () => useAuthStore.getState().generation;

beforeEach(() => {
  resetAuthStoreForTests();
  useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: 'token-one' }));
});
afterEach(() => resetAuthStoreForTests());

function world({ timeoutMs, refreshSession, ...mockOptions } = {}) {
  const mock = createAccountWriteMock(mockOptions);
  server.use(...mock.handlers);
  const client = createHttpClient({ baseUrl: 'http://localhost/api/v1', timeoutMs });
  const transport = createAuthTransport({ client, getAuth: readAuthSnapshot, refreshSession });
  return { mock, writer: createAccountWriteTransport({ transport, getAuth: readAuthSnapshot }) };
}
const list = { watchlistId: 5, name: 'Pantauan Utama', items: [] };

describe('the allowed operations', () => {
  it('sends each one with the Bearer token, the right method and body, no Idempotency-Key and no other custom header, and reads the answer', async () => {
    const { writer, mock } = world({ watchlists: [list] });
    const g = generation();
    expect((await writer.request('POST', '/watchlists', { body: { name: 'Bank favorit' }, generation: g })).data).toEqual({ watchlistId: 100, name: 'Bank favorit' });
    expect((await writer.request('POST', '/watchlists/5/items', { body: { instrumentId: 3 }, generation: g })).data).toEqual({ instrumentId: 3, alreadyThere: false });
    expect((await writer.request('POST', '/watchlists/5/items', { body: { instrumentId: 3 }, generation: g })).data.alreadyThere).toBe(true);
    expect((await writer.request('DELETE', '/watchlists/5/items/3', { generation: g })).status).toBe(204);
    expect((await writer.request('POST', '/notifications/10/read', { generation: g })).data.notificationId).toBe(10);
    expect((await writer.request('POST', '/notifications/read-all', { generation: g })).data).toEqual({ updated: 0 });
    expect((await writer.request('POST', '/me/devices/2/revoke', { generation: g })).data).toEqual({ deviceId: 2, sessionsEnded: 1, currentSessionEnded: false });
    const writes = mock.writes();
    expect(writes.map((call) => `${call.method} ${call.path}`)).toEqual([
      'POST /watchlists', 'POST /watchlists/5/items', 'POST /watchlists/5/items', 'DELETE /watchlists/5/items/3', 'POST /notifications/10/read', 'POST /notifications/read-all', 'POST /me/devices/2/revoke',
    ]);
    for (const call of writes) {
      expect(call.headers.authorization).toBe('Bearer token-one');
      expect(call.headers['idempotency-key']).toBeUndefined();
    }
    expect(writes[0].body).toEqual({ name: 'Bank favorit' });
    expect(writes[3].body).toBeUndefined();
  });
});

describe('the changes of lists, devices, settings and statements (against the handlers of the demo)', () => {
  it('each one is sent once and its answer is read', async () => {
    const { writer } = world();
    const send = async (method, path, body) => (await writer.request(method, path, { ...(body ? { body } : {}), generation: generation() })).data;
    expect(await send('DELETE', '/watchlists/1')).toEqual({ deleted: true });
    expect((await send('PATCH', '/me/devices/2', { label: 'Ponsel lama' })).label).toBe('Ponsel lama');
    expect(await send('PUT', '/me/notification-preferences', { preferences: [{ category: 'COMMUNITY', channel: 'EMAIL', enabled: true }] })).toHaveLength(24);
    expect((await send('POST', '/me/consents', { purposeCode: 'PORTFOLIO_AI', version: 1, action: 'GRANT' })).permitted).toBe(true);
    expect(await send('PUT', '/me/preferences', { theme: 'DARK', hideBalances: true })).toMatchObject({ theme: 'DARK', hideBalances: true, languageCode: 'id' });
    expect(await send('POST', '/accounts/1/statements', { month: '2026-11', paperRunId: 1 })).toEqual({ documentId: 3, alreadyThere: true });
    server.use(http.post(apiPath('/auth/password'), async ({ request }) => new HttpResponse(null, { status: Object.keys(await request.json()).join() === 'currentPassword,newPassword' ? 204 : 400 })));
    expect(await send('POST', '/auth/password', { currentPassword: 'Sandi-lama-uji-12', newPassword: 'Sandi-baru-uji-34' })).toEqual({ changed: true });
  });

  it('an answer that does not show the change is INVALID_RESPONSE, and an uncertain outcome', async () => {
    const { writer } = world();
    server.use(http.put(apiPath('/me/preferences'), () => HttpResponse.json({ languageCode: 'id', theme: 'LIGHT', hideBalances: false, compactLayout: false, updatedAt: null })));
    const { error } = await settle(writer.request('PUT', '/me/preferences', { body: { theme: 'DARK' }, generation: generation() }));
    expect(error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
  });
});

describe('what is refused before anything is sent', () => {
  const g = () => ({ generation: generation() });
  const cases = [
    ['order submission', 'POST', '/orders', { body: {} }],
    ['order cancellation', 'POST', '/orders/7/cancel', {}],
    ['order cancellation by DELETE', 'DELETE', '/orders/7', {}],
    ['paper run creation', 'POST', '/accounts/1/runs', { body: {} }],
    ['paper run creation, short path', 'POST', '/runs', { body: {} }],
    ['funding', 'POST', '/accounts/1/funding', { body: {} }],
    ['a transfer', 'POST', '/transfers', { body: {} }],
    ['a statement for a month that is none', 'POST', '/accounts/1/statements', { body: { month: '2026-13', paperRunId: 1 } }],
    ['a statement without its run', 'POST', '/accounts/1/statements', { body: { month: '2026-11' } }],
    ['an empty list of switches', 'PUT', '/me/notification-preferences', { body: { preferences: [] } }],
    ['a switch of an unknown kind', 'PUT', '/me/notification-preferences', { body: { preferences: [{ category: 'X', channel: 'EMAIL', enabled: true }] } }],
    ['a device name over 60 characters', 'PATCH', '/me/devices/2', { body: { label: 'x'.repeat(61) } }],
    ['accepting the terms from here', 'POST', '/me/consents', { body: { purposeCode: 'TERMS_ACCEPTANCE', version: 2, action: 'ACCEPT' } }],
    ['a consent that is neither given nor withdrawn', 'POST', '/me/consents', { body: { purposeCode: 'PORTFOLIO_AI', version: 1, action: 'DECLINE' } }],
    ['no preference at all', 'PUT', '/me/preferences', { body: {} }],
    ['an unknown preference', 'PUT', '/me/preferences', { body: { theme: 'DARK', textScale: 1 } }],
    ['sign-out', 'POST', '/auth/logout', {}],
    ['a refresh', 'POST', '/auth/refresh', {}],
    ['an unknown path', 'POST', '/watchlists/5/rename', {}],
    ['an unsupported method on a known path', 'PUT', '/watchlists', { body: { name: 'x' } }],
    ['GET on a known path', 'GET', '/watchlists', {}],
    ['a lower-case method', 'post', '/watchlists', { body: { name: 'x' } }],
    ['a query string', 'POST', '/notifications/read-all?x=1', {}],
    ['a dot segment', 'POST', '/watchlists/5/../orders', {}],
    ['an encoded path', 'POST', '/watchlists/%35/items', { body: { instrumentId: 1 } }],
    ['an absolute URL', 'POST', 'http://evil.test/watchlists', { body: { name: 'x' } }],
    ['a trailing slash', 'POST', '/watchlists/', { body: { name: 'x' } }],
    ['an id with a leading zero', 'POST', '/notifications/010/read', {}],
    ['an id that is not a safe integer', 'POST', '/notifications/99999999999999999999/read', {}],
    ['a body on a call that takes none', 'POST', '/notifications/10/read', { body: {} }],
    ['a body with an extra field', 'POST', '/watchlists', { body: { name: 'x', extra: 1 } }],
    ['an empty list name', 'POST', '/watchlists', { body: { name: '   ' } }],
    ['a list name over 80 characters', 'POST', '/watchlists', { body: { name: 'x'.repeat(81) } }],
    ['an instrument id that is text', 'POST', '/watchlists/5/items', { body: { instrumentId: '3' } }],
    ['an Idempotency-Key', 'POST', '/watchlists', { body: { name: 'x' }, headers: { 'Idempotency-Key': 'k' } }],
    ['an Authorization header', 'POST', '/notifications/read-all', { headers: { Authorization: 'Bearer other' } }],
    ['a replay option', 'POST', '/notifications/read-all', { replay: 'safe' }],
    ['an auth option', 'POST', '/notifications/read-all', { auth: 'none' }],
  ];
  it.each(cases)('%s: INVALID_REQUEST and no request leaves', async (_name, method, path, input) => {
    const { writer, mock } = world();
    const result = await settle(writer.request(method, path, { ...g(), ...input }));
    expect(result.ok).toBe(false);
    expect(result.error).toBeInstanceOf(AppError);
    expect(result.error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(mock.calls).toEqual([]);
  });

  it('refuses a write without the generation it started under, or with one that is not a whole number', async () => {
    const { writer, mock } = world();
    for (const input of [{}, { generation: '1' }, { generation: -1 }, { generation: 1.5 }, undefined, null, 5]) {
      const result = await settle(writer.request('POST', '/notifications/read-all', input));
      expect(result.error?.code).toBe(ERROR_CODES.INVALID_REQUEST);
    }
    expect(mock.calls).toEqual([]);
  });
});

describe('the authentication context', () => {
  it('sends nothing for another generation, after sign-out, or when nobody is signed in', async () => {
    const { writer, mock } = world();
    const old = generation();
    useAuthStore.getState().clearSession();
    for (const g of [old, generation()]) {
      const result = await settle(writer.request('POST', '/notifications/read-all', { generation: g }));
      expect(result.error.code).toBe(ERROR_CODES.REQUEST_ABORTED);
      expect(result.error.outcomeUncertain).toBe(false);
    }
    expect(mock.calls).toEqual([]);
    useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: 'token-two' }));
    const result = await settle(writer.request('POST', '/notifications/read-all', { generation: old }));
    expect(result.error.code).toBe(ERROR_CODES.REQUEST_ABORTED);
    expect(mock.calls).toEqual([]);
  });

  it('DISCARDS the answer of a write that finished after sign-out: REQUEST_ABORTED, uncertain, the change was made on the server', async () => {
    const { writer, mock } = world({ directive: () => ({ delayMs: 50 }) });
    const pending = settle(writer.request('POST', '/notifications/read-all', { generation: generation() }));
    await vi.waitFor(() => expect(mock.calls).toHaveLength(1));
    useAuthStore.getState().clearSession();
    const result = await pending;
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(ERROR_CODES.REQUEST_ABORTED);
    expect(result.error.outcomeUncertain).toBe(true);
  });

  it('DISCARDS the answer when another account signed in while the write was on the wire (a session switch): nothing is applied to the new session', async () => {
    const { writer, mock } = world({ directive: () => ({ delayMs: 50 }), watchlists: [list] });
    const pending = settle(writer.request('POST', '/watchlists/5/items', { body: { instrumentId: 3 }, generation: generation() }));
    await vi.waitFor(() => expect(mock.calls).toHaveLength(1));
    useAuthStore.getState().clearSession();
    useAuthStore.getState().setSession(sessionOf({ ...CUSTOMER, userId: 9, username: 'orang_lain' }, { accessToken: 'token-other' }));
    const result = await pending;
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(ERROR_CODES.REQUEST_ABORTED);
  });

  it('discards a FAILURE that arrives after the session changed too (it is the old session\'s news)', async () => {
    const { writer, mock } = world({ directive: () => ({ delayMs: 50, refuse: { status: 503 } }) });
    const pending = settle(writer.request('POST', '/notifications/read-all', { generation: generation() }));
    await vi.waitFor(() => expect(mock.calls).toHaveLength(1));
    useAuthStore.getState().clearSession();
    expect((await pending).error.code).toBe(ERROR_CODES.REQUEST_ABORTED);
  });
});

describe('no replay, no retry, no speculative key', () => {
  it('does not refresh or send a write again after 401 TOKEN_EXPIRED: one request, the 401 comes back as it is', async () => {
    const refreshSession = vi.fn(async () => {});
    const { writer, mock } = world({ refreshSession, directive: () => ({ refuse: { status: 401, code: 'TOKEN_EXPIRED' } }) });
    const result = await settle(writer.request('POST', '/notifications/read-all', { generation: generation() }));
    expect(result.error.status).toBe(401);
    expect(result.error.code).toBe('TOKEN_EXPIRED');
    expect(refreshSession).not.toHaveBeenCalled();
    expect(mock.writes()).toHaveLength(1);
  });

  it.each([[503, 'SERVICE_UNAVAILABLE'], [502, 'BAD_GATEWAY'], [504, 'GATEWAY_TIMEOUT'], [500, 'INTERNAL_ERROR']])('sends once on %i and never again', async (status, code) => {
    const { writer, mock } = world({ directive: () => ({ refuse: { status, code } }) });
    const result = await settle(writer.request('POST', '/watchlists', { body: { name: 'x' }, generation: generation() }));
    expect(result.ok).toBe(false);
    expect(mock.writes()).toHaveLength(1);
  });

  it('a lost connection is an uncertain outcome and is not sent again; the change may exist on the server', async () => {
    const { writer, mock } = world({ directive: () => ({ createThenNetworkError: true }) });
    const result = await settle(writer.request('POST', '/watchlists', { body: { name: 'Pantauan Utama' }, generation: generation() }));
    expect(result.error.code).toBe(ERROR_CODES.NETWORK_ERROR);
    expect(result.error.outcomeUncertain).toBe(true);
    expect(mock.writes()).toHaveLength(1);
    expect(mock.created).toHaveLength(1);
  });

  it('a timeout after a write was sent is an uncertain outcome (REQUEST_TIMEOUT) and is not sent again', async () => {
    const { writer, mock } = world({ timeoutMs: 40, directive: () => ({ delayMs: 400 }) });
    const result = await settle(writer.request('DELETE', '/watchlists/5/items/3', { generation: generation() }));
    expect(result.error.code).toBe(ERROR_CODES.REQUEST_TIMEOUT);
    expect(result.error.outcomeUncertain).toBe(true);
    expect(mock.writes()).toHaveLength(1);
  });

  it('a caller abort before the call leaves sends nothing and is not an uncertain outcome', async () => {
    const { writer, mock } = world();
    const controller = new AbortController();
    controller.abort();
    const result = await settle(writer.request('POST', '/notifications/read-all', { generation: generation(), signal: controller.signal }));
    expect(result.error.code).toBe(ERROR_CODES.REQUEST_ABORTED);
    expect(result.error.outcomeUncertain).toBe(false);
    expect(mock.writes()).toEqual([]);
  });
});

describe('duplicate requests', () => {
  it('the same write while it is on the wire shares ONE request (a double click sends one change)', async () => {
    const { writer, mock } = world({ directive: () => ({ delayMs: 40 }), watchlists: [list] });
    const input = { body: { instrumentId: 3 }, generation: generation() };
    const [a, b] = await Promise.all([writer.request('POST', '/watchlists/5/items', input), writer.request('POST', '/watchlists/5/items', input)]);
    expect(a).toEqual(b);
    expect(mock.writes()).toHaveLength(1);
  });

  it('a different write at the same time is sent; and the same write AFTER the first finished is a new, deliberate request', async () => {
    const { writer, mock } = world({ watchlists: [list] });
    const g = generation();
    await Promise.all([writer.request('POST', '/watchlists/5/items', { body: { instrumentId: 3 }, generation: g }), writer.request('POST', '/watchlists/5/items', { body: { instrumentId: 4 }, generation: g })]);
    expect(mock.writes()).toHaveLength(2);
    await writer.request('POST', '/watchlists/5/items', { body: { instrumentId: 3 }, generation: g });
    expect(mock.writes()).toHaveLength(3);
  });

  it('a failed shared write frees the slot, so a later attempt is possible and a failure is shared by both callers', async () => {
    let first = true;
    const { writer, mock } = world({ directive: () => (first ? ((first = false), { delayMs: 30, refuse: { status: 503 } }) : undefined) });
    const input = { generation: generation() };
    const both = await Promise.all([settle(writer.request('POST', '/notifications/read-all', input)), settle(writer.request('POST', '/notifications/read-all', input))]);
    expect(both.every((r) => !r.ok)).toBe(true);
    expect(mock.writes()).toHaveLength(1);
    expect((await writer.request('POST', '/notifications/read-all', input)).status).toBe(200);
  });
});

describe('answers that are not what was asked', () => {
  it.each([
    ['watchlist about another name', 'POST', '/watchlists', { name: 'Bank favorit' }, undefined],
    ['item about another instrument', 'POST', '/watchlists/5/items', { instrumentId: 3 }, undefined],
    ['a 204 that has a body', 'DELETE', '/watchlists/5/items/3', undefined, undefined],
    ['notification of another id', 'POST', '/notifications/10/read', undefined, undefined],
    ['device removal of another device', 'POST', '/me/devices/2/revoke', undefined, undefined],
  ])('%s: INVALID_RESPONSE with an uncertain outcome (the server may have done it)', async (_name, method, path, body) => {
    const { writer } = world({ directive: () => ({ otherResource: true }), watchlists: [list] });
    const result = await settle(writer.request(method, path, { ...(body ? { body } : {}), generation: generation() }));
    expect(result.error.code).toBe(ERROR_CODES.INVALID_RESPONSE);
    expect(result.error.outcomeUncertain).toBe(true);
  });

  it('an HTML 200 (a gateway page) is INVALID_RESPONSE with an uncertain outcome', async () => {
    const { writer } = world({ directive: () => ({ unreadable: true }) });
    const result = await settle(writer.request('POST', '/notifications/read-all', { generation: generation() }));
    expect(result.error.code).toBe(ERROR_CODES.INVALID_RESPONSE);
    expect(result.error.outcomeUncertain).toBe(true);
  });

  it('a backend refusal keeps its own code and is not an uncertain outcome (404 for another user\'s list, 409 WATCHLIST_FULL)', async () => {
    const { writer } = world({ directive: ({ path }) => (path.includes('/items') ? { refuse: { status: 409, code: 'WATCHLIST_FULL' } } : undefined), watchlists: [list] });
    const full = await settle(writer.request('POST', '/watchlists/5/items', { body: { instrumentId: 3 }, generation: generation() }));
    expect([full.error.status, full.error.code, full.error.outcomeUncertain]).toEqual([409, 'WATCHLIST_FULL', false]);
    const missing = await settle(writer.request('POST', '/notifications/999/read', { generation: generation() }));
    expect([missing.error.status, missing.error.code]).toEqual([404, 'NOTIFICATION_NOT_FOUND']);
  });
});
