// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { createAccountWriteMock } from '../test/accountWriteMock.js';
import { setupMockServer } from '../test/mockServer.js';
import { AppError, ERROR_CODES } from './appError.js';
import { createAccountWriteApi, DEFAULT_WATCHLIST_NAME } from './accountWriteApi.js';
import { createAccountWriteTransport } from './accountWriteTransport.js';
import { createAuthTransport } from './authTransport.js';
import { readAuthSnapshot } from './authTransportSetup.js';
import { createDeviceApi } from './deviceApi.js';
import { createHttpClient } from './httpClient.js';
import { createMarketApi } from './marketApi.js';

/** The write API on the real transports against the isolated MSW mock (src/test/accountWriteMock.js; directives are TEST MECHANISMS). */
setupMockServer();

const settle = (promise) => promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
const generation = () => useAuthStore.getState().generation;

beforeEach(() => {
  resetAuthStoreForTests();
  useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: 'token-one' }));
});
afterEach(() => resetAuthStoreForTests());

function world({ timeoutMs, ...mockOptions } = {}) {
  const mock = createAccountWriteMock(mockOptions);
  server.use(...mock.handlers);
  const client = createHttpClient({ baseUrl: 'http://localhost/api/v1', timeoutMs });
  const transport = createAuthTransport({ client, getAuth: readAuthSnapshot });
  const readOnly = { get: (path, options = {}) => transport.get(path, { ...options, auth: 'bearer' }) };
  const api = createAccountWriteApi({
    writeTransport: createAccountWriteTransport({ transport, getAuth: readAuthSnapshot }),
    listWatchlists: (options) => createMarketApi(readOnly).listWatchlists(options),
    listDevices: (options) => createDeviceApi(readOnly).listDevices(options),
  });
  return { mock, api };
}
const posts = (mock) => mock.calls.filter((call) => call.method === 'POST' && call.path === '/watchlists');

describe('the default watchlist (K8)', () => {
  it('the name is the approved one', () => {
    expect(DEFAULT_WATCHLIST_NAME).toBe('Pantauan Utama');
  });

  it('is never made unless the user started the action: nothing is sent, not even a read', async () => {
    const { api, mock } = world();
    for (const userInitiated of [undefined, false, 'true', 1]) {
      const result = await settle(api.createDefaultWatchlist({ userInitiated, generation: generation() }));
      expect(result.error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    }
    expect((await settle(api.createDefaultWatchlist())).ok).toBe(false);
    expect(mock.calls).toEqual([]);
  });

  it('reads first, then makes exactly one POST with only the name, when the user has no list', async () => {
    const { api, mock } = world();
    const result = await api.createDefaultWatchlist({ userInitiated: true, generation: generation() });
    expect(result).toEqual({ outcome: 'created', watchlist: { watchlistId: 100, name: 'Pantauan Utama' }, createdByThisRequest: true });
    expect(mock.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /watchlists', 'POST /watchlists']);
    expect(mock.calls[1].body).toEqual({ name: 'Pantauan Utama' });
  });

  it('sends no POST when the user already has a list: it uses "Pantauan Utama" when there is one, else the oldest', async () => {
    const lists = [{ watchlistId: 1, name: 'Bank', items: [] }, { watchlistId: 2, name: 'Pantauan Utama', items: [] }];
    const a = world({ watchlists: lists });
    expect((await a.api.createDefaultWatchlist({ userInitiated: true, generation: generation() })).watchlist.watchlistId).toBe(2);
    expect(posts(a.mock)).toEqual([]);
  });

  it('after a lost answer it does NOT post again: it reads back, finds the list, and says it does not know whether THIS request made it', async () => {
    const { api, mock } = world({ directive: () => ({ createThenNetworkError: true }) });
    const result = await api.createDefaultWatchlist({ userInitiated: true, generation: generation() });
    expect(result.outcome).toBe('present-after-uncertain');
    expect(result.createdByThisRequest).toBeNull();
    expect(posts(mock)).toHaveLength(1);
    expect(mock.calls.map((c) => c.method)).toEqual(['GET', 'POST', 'GET']);
  });

  it('after a timeout (the change was made, the answer was late) it reads back, once, and never posts twice', async () => {
    const { api, mock } = world({ timeoutMs: 40, directive: () => ({ lateAnswerMs: 300 }) });
    const result = await api.createDefaultWatchlist({ userInitiated: true, generation: generation() });
    expect(result.outcome).toBe('present-after-uncertain');
    expect(result.createdByThisRequest).toBeNull();
    expect(posts(mock)).toHaveLength(1);
  });

  it('after a timeout where the read-back does not yet show the list, the uncertainty stays: REQUEST_TIMEOUT, uncertain, one POST', async () => {
    const { api, mock } = world({ timeoutMs: 40, directive: () => ({ delayMs: 300 }) });
    const result = await settle(api.createDefaultWatchlist({ userInitiated: true, generation: generation() }));
    expect(result.error.code).toBe(ERROR_CODES.REQUEST_TIMEOUT);
    expect(result.error.outcomeUncertain).toBe(true);
    expect(posts(mock)).toHaveLength(1);
  });

  it('keeps the uncertainty when the read-back shows no list: the ORIGINAL uncertain error, no second POST', async () => {
    const { api, mock } = world({ directive: () => ({ networkError: true }) });
    const result = await settle(api.createDefaultWatchlist({ userInitiated: true, generation: generation() }));
    expect(result.error.code).toBe(ERROR_CODES.NETWORK_ERROR);
    expect(result.error.outcomeUncertain).toBe(true);
    expect(posts(mock)).toHaveLength(1);
  });

  it('keeps the uncertainty when the read-back itself fails', async () => {
    let reads = 0;
    const { api } = world({ directive: () => ({ createThenNetworkError: true }) });
    server.use(...[]);
    const original = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input?.url ?? input);
      if (url.endsWith('/watchlists') && (init?.method ?? input?.method) !== 'POST') {
        reads += 1;
        if (reads >= 2) throw new TypeError('offline');
      }
      return original(input, init);
    });
    try {
      const result = await settle(api.createDefaultWatchlist({ userInitiated: true, generation: generation() }));
      expect(result.ok).toBe(false);
      expect(result.error.outcomeUncertain).toBe(true);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('a 409 is NOT success by itself: with the list on the read-back it is "present-after-conflict" (this request is not claimed to have made it)', async () => {
    const seed = { watchlistId: 7, name: 'Pantauan Utama', items: [] }; // another tab made it between our read and our POST
    const { api, mock } = world({ directive: () => ({ seed, refuse: { status: 409, code: 'WATCHLIST_NAME_TAKEN' } }) });
    const result = await api.createDefaultWatchlist({ userInitiated: true, generation: generation() });
    expect(result).toEqual({ outcome: 'present-after-conflict', watchlist: { watchlistId: 7, name: 'Pantauan Utama' }, createdByThisRequest: null });
    expect(posts(mock)).toHaveLength(1);
    expect(mock.calls.map((c) => c.method)).toEqual(['GET', 'POST', 'GET']);
  });

  it('a 409 that the read-back can not explain (no such list) stays an error: never treated as success', async () => {
    const { api, mock } = world({ directive: () => ({ refuse: { status: 409, code: 'WATCHLIST_LIMIT_REACHED' } }) });
    const result = await settle(api.createDefaultWatchlist({ userInitiated: true, generation: generation() }));
    expect(result.error.status).toBe(409);
    expect(result.error.code).toBe('WATCHLIST_LIMIT_REACHED');
    expect(posts(mock)).toHaveLength(1);
  });

  it('an error that is not uncertain (503 is, 400 is not) is rethrown without a read-back', async () => {
    const { api, mock } = world({ directive: () => ({ refuse: { status: 400, code: 'VALIDATION_FAILED' } }) });
    const result = await settle(api.createDefaultWatchlist({ userInitiated: true, generation: generation() }));
    expect(result.error.status).toBe(400);
    expect(mock.calls.map((c) => c.method)).toEqual(['GET', 'POST']);
  });

  it('applies nothing when the session changed during the read-back', async () => {
    const { api, mock } = world({ directive: () => ({ delayMs: 80, createThenNetworkError: true }) });
    const pending = settle(api.createDefaultWatchlist({ userInitiated: true, generation: generation() }));
    await vi.waitFor(() => expect(mock.calls.some((c) => c.method === 'POST')).toBe(true));
    useAuthStore.getState().clearSession();
    const result = await pending;
    expect(result.ok).toBe(false);
  });
});

describe('item and notification writes', () => {
  it('add, remove, mark read and mark all read go through the allowlist and return the checked answers', async () => {
    const { api, mock } = world({ watchlists: [{ watchlistId: 5, name: 'Pantauan Utama', items: [] }] });
    const g = generation();
    expect((await api.addWatchlistItem({ watchlistId: 5, instrumentId: 3, generation: g })).data.instrumentId).toBe(3);
    expect((await api.removeWatchlistItem({ watchlistId: 5, instrumentId: 3, generation: g })).status).toBe(204);
    expect((await api.markNotificationRead({ notificationId: 10, generation: g })).data.notificationId).toBe(10);
    expect((await api.markAllNotificationsRead({ generation: g })).data.updated).toBe(0);
    expect(mock.writes()).toHaveLength(4);
  });

  it('an id that is not a positive whole number never leaves (the allowlist refuses the path)', async () => {
    const { api, mock } = world();
    for (const call of [
      api.addWatchlistItem({ watchlistId: '5/../orders', instrumentId: 3, generation: generation() }),
      api.markNotificationRead({ notificationId: -1, generation: generation() }),
      api.removeWatchlistItem({ watchlistId: 5, instrumentId: 'x', generation: generation() }),
    ]) {
      expect((await settle(call)).error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    }
    expect(mock.calls).toEqual([]);
  });
});

describe('device revocation (K4)', () => {
  it('removes a device that a fresh list proves is not the current one: one list read, one POST, no body, no key', async () => {
    const { api, mock } = world();
    expect(await api.revokeDevice({ deviceId: 2, generation: generation() })).toEqual({ deviceId: 2, sessionsEnded: 1 });
    expect(mock.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /me/devices', 'POST /me/devices/2/revoke']);
    expect(mock.calls[1].body).toBeUndefined();
    expect(mock.calls[1].headers['idempotency-key']).toBeUndefined();
  });

  it('refuses the current device, and sends nothing but the list read', async () => {
    const { api, mock } = world();
    const result = await settle(api.revokeDevice({ deviceId: 1, generation: generation() }));
    expect(result.error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(mock.writes()).toEqual([]);
  });

  it('stays unavailable when no device is current (identity not established): nothing is sent', async () => {
    const devices = [
      { deviceId: 1, label: 'A', clientType: 'WEB', status: 'TRUSTED', current: false, pushRegistered: false, createdAt: '2026-12-01T01:00:00Z', lastSeenAt: null, trustedAt: null },
      { deviceId: 2, label: 'B', clientType: 'MOBILE', status: 'TRUSTED', current: false, pushRegistered: false, createdAt: '2026-12-02T01:00:00Z', lastSeenAt: null, trustedAt: null },
    ];
    const { api, mock } = world({ devices });
    expect((await settle(api.revokeDevice({ deviceId: 2, generation: generation() }))).error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(mock.writes()).toEqual([]);
  });

  it('refuses a device that is not in the list and an unreadable list (a device without `current`)', async () => {
    const { api, mock } = world();
    expect((await settle(api.revokeDevice({ deviceId: 99, generation: generation() }))).error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    const bad = world({ devices: [{ deviceId: 2, label: 'B', status: 'TRUSTED', clientType: null, pushRegistered: false, createdAt: '2026-12-02T01:00:00Z' }] });
    expect((await settle(bad.api.revokeDevice({ deviceId: 2, generation: generation() }))).error.code).toBe(ERROR_CODES.INVALID_RESPONSE);
    expect(mock.writes()).toEqual([]);
    expect(bad.mock.writes()).toEqual([]);
  });

  it('turns a "this session ended" answer, which the device check did not expect, into an uncertain INVALID_RESPONSE and leaves the auth state alone', async () => {
    const { api } = world({ directive: () => ({ markCurrent: true }) });
    const before = { generation: generation(), status: useAuthStore.getState().status };
    const result = await settle(api.revokeDevice({ deviceId: 2, generation: generation() }));
    expect(result.error.code).toBe(ERROR_CODES.INVALID_RESPONSE);
    expect(result.error.outcomeUncertain).toBe(true);
    expect({ generation: generation(), status: useAuthStore.getState().status }).toEqual(before);
  });

  it('applies nothing when the session changed after the list was read', async () => {
    const { api, mock } = world();
    const pending = settle(api.revokeDevice({ deviceId: 2, generation: generation() }));
    useAuthStore.getState().clearSession();
    expect((await pending).ok).toBe(false);
    expect(mock.writes()).toEqual([]);
  });
});

describe('the factory', () => {
  it('needs the write transport and both reads', () => {
    expect(() => createAccountWriteApi()).toThrow(TypeError);
    expect(() => createAccountWriteApi({ writeTransport: { request() {}, isCurrent() {} } })).toThrow(TypeError);
    expect(new AppError('x')).toBeInstanceOf(Error);
  });
});
