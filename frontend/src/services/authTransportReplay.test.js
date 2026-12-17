// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../mocks/auth/index.js';
import { MOCK_ONLY_SIGN_IN_PHRASE } from '../mocks/auth/credentials.js';
import { server } from '../mocks/server.js';
import { CUSTOMER, STAFF, sessionOf } from '../test/authFixtures.js';
import { REFRESH_LOCK_NAME } from './refreshLock.js';
import { createFakeLockManager, installLocks } from '../test/fakeLocks.js';
import { setupMockServer } from '../test/mockServer.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { AppError, ERROR_CODES } from './appError.js';
import { acceptRefreshedSession } from './authRefreshSetup.js';
import { createAuthTransport } from './authTransport.js';
import { readAuthSnapshot } from './authTransportSetup.js';
import { createHttpClient } from './httpClient.js';
import { createRefreshCoordinator } from './refreshCoordinator.js';

/**
 * Automatic refresh and safe replay (Batch 8c-4): the transport with the real HTTP client, the real auth store and the real
 * single-flight coordinator. A "server" is a fake fetch that answers 401 TOKEN_EXPIRED to the tokens listed as expired; the
 * refresh is a function the test controls. Further down the same is done with the mock API (MSW) and the real composition.
 */
const store = () => useAuthStore.getState();
const settle = (promise) => promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
const deferred = () => {
  const d = {};
  d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
  return d;
};
const envelope = (code, status) => new Response(JSON.stringify({ error: { code, message: 'x', details: [], requestId: 'req-test' } }), { status, headers: { 'Content-Type': 'application/json' } });
const okBody = (token) => new Response(JSON.stringify({ ok: true, token }), { status: 200, headers: { 'Content-Type': 'application/json' } });
const answerOf = (token, userId = CUSTOMER.userId) => ({ accessToken: token, accessTokenExpiresAt: '2026-12-14T08:30:00Z', sessionExpiresAt: '2026-12-21T08:00:00Z', user: { userId } });
const signIn = (user = CUSTOMER, token = 'token-one') => store().setSession(sessionOf(user, { accessToken: token }));
const bearerOf = (call) => call.headers.get('Authorization');

/**
 * @param {object} [options]
 * @param {string[]} [options.expired] tokens the fake server calls expired
 * @param {(call: object) => Promise<Response> | Response | undefined} [options.intercept] answers a call itself (return undefined for the normal answer)
 */
function world({ expired = ['token-one'], intercept } = {}) {
  const calls = [];
  const expiredTokens = new Set(expired);
  const fetch = vi.fn(async (url, init) => {
    const call = { url, init, method: init.method, headers: new Headers(init.headers) };
    calls.push(call);
    const custom = intercept ? await intercept(call) : undefined;
    if (custom) return custom;
    const token = call.headers.get('Authorization')?.replace('Bearer ', '') ?? null;
    return token !== null && expiredTokens.has(token) ? envelope('TOKEN_EXPIRED', 401) : okBody(token);
  });
  const client = createHttpClient({ baseUrl: '/api/v1', fetch });

  const refreshes = [];
  const refreshFn = vi.fn(() => {
    const d = deferred();
    refreshes.push(d);
    return d.promise;
  });
  const coordinator = createRefreshCoordinator({
    refresh: refreshFn, getAuth: readAuthSnapshot, accept: acceptRefreshedSession, runExclusive: (task) => task(),
  });
  const refreshSession = vi.fn((options) => coordinator.refreshSession(options));
  const transport = createAuthTransport({ client, getAuth: readAuthSnapshot, refreshSession });
  return { transport, calls, fetch, refreshes, refreshFn, refreshSession, coordinator, expiredTokens };
}
/** Let the refresh that is waiting give a new token. */
const finishRefresh = (w, index = 0, token = 'token-two') => w.refreshes[index].resolve(answerOf(token));

beforeEach(() => resetAuthStoreForTests());

describe('a read that finds the token expired', () => {
  it('a valid token: one request, no refresh', async () => {
    const w = world({ expired: [] });
    signIn();
    const result = await w.transport.get('/orders', { auth: 'bearer' });
    expect(result.data).toEqual({ ok: true, token: 'token-one' });
    expect(w.calls).toHaveLength(1);
    expect(w.refreshSession).not.toHaveBeenCalled();
  });

  it('TOKEN_EXPIRED: ONE refresh, then ONE replay with the new token; the answer of the replay is what the caller gets', async () => {
    const w = world();
    signIn();
    const pending = w.transport.get('/orders', { auth: 'bearer', query: { accountId: 1 } });
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalledTimes(1));
    expect(w.calls).toHaveLength(1);
    finishRefresh(w);
    const result = await pending;
    expect(result.data).toEqual({ ok: true, token: 'token-two' });
    expect(w.calls.map(bearerOf)).toEqual(['Bearer token-one', 'Bearer token-two']);
    expect(w.calls[1].url).toBe(w.calls[0].url); // the same request: path and query
    expect(w.calls[1].method).toBe('GET');
    expect(w.refreshFn).toHaveBeenCalledTimes(1);
    expect(store().accessToken).toBe('token-two');
  });

  it('the replay carries the caller\'s other headers and signal, and the original options are not modified', async () => {
    const w = world();
    signIn();
    const controller = new AbortController();
    const options = Object.freeze({ auth: 'bearer', signal: controller.signal, headers: Object.freeze({ 'X-Trace': 'abc' }), query: Object.freeze({ a: 1 }) });
    const pending = w.transport.get('/orders', options);
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalled());
    finishRefresh(w);
    await pending;
    expect(w.calls[1].headers.get('X-Trace')).toBe('abc');
    expect(w.calls[1].headers.get('Accept')).toBe('application/json');
    expect(w.refreshSession).toHaveBeenCalledWith({ signal: controller.signal });
    expect(options.headers).toEqual({ 'X-Trace': 'abc' });
  });

  it('HEAD is NOT refreshed or replayed: no body means no code to read, and nothing is assumed (even if a fake server sends one)', async () => {
    const w = world();
    signIn();
    const outcome = await settle(w.transport.request('HEAD', '/orders', { auth: 'bearer' }));
    expect(outcome.ok).toBe(false);
    expect(w.calls.map((call) => [call.method, bearerOf(call)])).toEqual([['HEAD', 'Bearer token-one']]);
    expect(w.refreshSession).not.toHaveBeenCalled();
    expect(w.refreshFn).not.toHaveBeenCalled();
    expect(store().accessToken).toBe('token-one');
  });

  it('a real HEAD answer (401, no body) is just an error: no refresh, no replay', async () => {
    const w = world({ intercept: () => new Response(null, { status: 401 }) });
    signIn();
    const outcome = await settle(w.transport.request('HEAD', '/orders', { auth: 'bearer' }));
    expect(outcome.error.status).toBe(401);
    expect(outcome.error.code).not.toBe('TOKEN_EXPIRED');
    expect(w.calls).toHaveLength(1);
    expect(w.refreshSession).not.toHaveBeenCalled();
  });

  it('GET with the very same answer IS refreshed and replayed once (the rule is about the method, not the answer)', async () => {
    const w = world();
    signIn();
    const pending = w.transport.request('GET', '/orders', { auth: 'bearer' });
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalledTimes(1));
    finishRefresh(w);
    await pending;
    expect(w.calls.map((call) => [call.method, bearerOf(call)])).toEqual([['GET', 'Bearer token-one'], ['GET', 'Bearer token-two']]);
  });

  it('a second TOKEN_EXPIRED is returned: no second refresh and no second replay', async () => {
    const w = world({ expired: ['token-one', 'token-two'] });
    signIn();
    const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalled());
    finishRefresh(w);
    const outcome = await pending;
    expect(outcome.ok).toBe(false);
    expect(outcome.error.code).toBe('TOKEN_EXPIRED');
    expect(w.calls).toHaveLength(2);
    expect(w.refreshFn).toHaveBeenCalledTimes(1);
    // and a later, separate call is a new request that may refresh again (the limit is per call, not forever)
    expect(w.calls.map(bearerOf)).toEqual(['Bearer token-one', 'Bearer token-two']);
  });

  it('a refresh that reports success but leaves the same token: nothing new to send with, so the original error is returned and nothing is replayed', async () => {
    const w = world();
    signIn();
    const refreshSession = vi.fn(async () => ({ status: 'refreshed' })); // claims success; the store keeps the expired token
    const transport = createAuthTransport({ client: createHttpClient({ baseUrl: '/api/v1', fetch: w.fetch }), getAuth: readAuthSnapshot, refreshSession });
    const outcome = await settle(transport.get('/orders', { auth: 'bearer' }));
    expect(outcome.error.code).toBe('TOKEN_EXPIRED');
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(w.calls).toHaveLength(1);
  });

  it('an error of the replay that is not TOKEN_EXPIRED is returned as it is', async () => {
    const w = world({ intercept: (call) => (bearerOf(call) === 'Bearer token-two' ? envelope('FORBIDDEN', 403) : undefined) });
    signIn();
    const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalled());
    finishRefresh(w);
    expect((await pending).error).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(w.calls).toHaveLength(2);
  });

  it('without a refresh function nothing is ever refreshed or replayed (the transport of 8c-1)', async () => {
    const w = world();
    const bare = createAuthTransport({ client: createHttpClient({ baseUrl: '/api/v1', fetch: w.fetch }), getAuth: readAuthSnapshot });
    signIn();
    expect((await settle(bare.get('/orders', { auth: 'bearer' }))).error.code).toBe('TOKEN_EXPIRED');
    expect(w.calls).toHaveLength(1);
  });
});

describe('concurrent reads', () => {
  it.each([2, 5, 10])('%i reads that all find the token expired: ONE refresh, each read is replayed ONCE', async (count) => {
    const w = world();
    signIn();
    const pending = Array.from({ length: count }, (_, n) => w.transport.get(`/orders/${n + 1}`, { auth: 'bearer' }));
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(w.calls).toHaveLength(count)); // all of them were sent with the old token
    finishRefresh(w);
    const results = await Promise.all(pending);

    expect(w.refreshFn).toHaveBeenCalledTimes(1);
    expect(w.calls).toHaveLength(count * 2); // count first attempts + count replays, never more
    expect(w.calls.slice(0, count).map(bearerOf)).toEqual(Array(count).fill('Bearer token-one'));
    expect(w.calls.slice(count).map(bearerOf)).toEqual(Array(count).fill('Bearer token-two'));
    const replayed = w.calls.slice(count).map((call) => call.url).sort();
    expect(replayed).toEqual(Array.from({ length: count }, (_, n) => `/api/v1/orders/${n + 1}`).sort()); // every read once
    for (const result of results) expect(result.data.token).toBe('token-two');
  });

  it('a read that finds the token expired AFTER the refresh finished does not start another refresh: it only replays', async () => {
    const lateGate = deferred();
    let late = 0;
    const w = world({
      intercept: async (call) => {
        if (call.url.endsWith('/orders/2') && bearerOf(call) === 'Bearer token-one') {
          late += 1;
          await lateGate.promise; // this answer arrives only after the refresh is over
        }
        return undefined;
      },
    });
    signIn();
    const first = w.transport.get('/orders/1', { auth: 'bearer' });
    const second = w.transport.get('/orders/2', { auth: 'bearer' });
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalledTimes(1));
    finishRefresh(w);
    expect((await first).data.token).toBe('token-two');
    expect(store().accessToken).toBe('token-two');
    lateGate.resolve();
    expect((await second).data.token).toBe('token-two');
    expect(late).toBe(1);
    expect(w.refreshFn).toHaveBeenCalledTimes(1); // no second refresh
    expect(w.refreshSession).toHaveBeenCalledTimes(1); // the late one did not even ask
    expect(w.calls.map(bearerOf).filter((value) => value === 'Bearer token-one')).toHaveLength(2);
  });
});

describe('what is never refreshed or replayed', () => {
  it.each([
    ['POST', (t, o) => t.post('/orders', { qty: 1 }, o)],
    ['PUT', (t, o) => t.put('/orders/1', { qty: 1 }, o)],
    ['PATCH', (t, o) => t.patch('/orders/1', { qty: 1 }, o)],
    ['DELETE', (t, o) => t.delete('/orders/1', o)],
  ])('%s: the error comes back at once, with its Idempotency-Key untouched', async (_method, send) => {
    const w = world();
    signIn();
    const key = '3f8f0a52-6d6c-4a58-9d0c-2f2a2c3d4e5f';
    const outcome = await settle(send(w.transport, { auth: 'bearer', headers: { 'Idempotency-Key': key } }));
    expect(outcome.error).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED', outcomeUncertain: false });
    expect(w.calls).toHaveLength(1);
    expect(w.calls[0].headers.get('Idempotency-Key')).toBe(key);
    expect(w.refreshSession).not.toHaveBeenCalled();
    expect(w.refreshFn).not.toHaveBeenCalled();
  });

  it('a write without a key is not given one', async () => {
    const w = world({ expired: [] });
    signIn();
    await w.transport.post('/orders', { qty: 1 }, { auth: 'bearer' });
    expect(w.calls[0].headers.has('Idempotency-Key')).toBe(false);
  });

  it('a write whose outcome is uncertain is not refreshed or replayed (network failure of a POST)', async () => {
    const w = world({ intercept: () => Promise.reject(new TypeError('Failed to fetch')) });
    signIn();
    const outcome = await settle(w.transport.post('/orders', { qty: 1 }, { auth: 'bearer', headers: { 'Idempotency-Key': 'k' } }));
    expect(outcome.error).toMatchObject({ code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true });
    expect(w.calls).toHaveLength(1);
    expect(w.refreshSession).not.toHaveBeenCalled();
  });

  it('an error that says outcomeUncertain is never recovered, even with TOKEN_EXPIRED and a read', async () => {
    const calls = [];
    const failing = new AppError('x', { code: 'TOKEN_EXPIRED', status: 401, outcomeUncertain: true });
    const stub = { request: async () => { calls.push('request'); throw failing; }, get: async () => { calls.push('get'); throw failing; }, post() {}, put() {}, patch() {}, delete() {} };
    const refreshSession = vi.fn();
    const transport = createAuthTransport({ client: stub, getAuth: readAuthSnapshot, refreshSession });
    signIn();
    expect((await settle(transport.get('/a', { auth: 'bearer' }))).error).toBe(failing);
    expect(calls).toEqual(['get']);
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it('an Authorization header of the caller: no refresh, no replay (the header is theirs)', async () => {
    for (const headers of [{ Authorization: 'Bearer token-one' }, { authorization: 'Bearer token-one' }, new Headers({ AUTHORIZATION: 'Bearer token-one' })]) {
      const w = world();
      signIn();
      const outcome = await settle(w.transport.get('/orders', { auth: 'bearer', headers }));
      expect(outcome.error.code).toBe('TOKEN_EXPIRED');
      expect(w.calls).toHaveLength(1);
      expect(w.refreshSession).not.toHaveBeenCalled();
      resetAuthStoreForTests();
    }
  });

  it('replay: "never" turns it off for that call; "safe" is the same as the default; anything else is INVALID_REQUEST', async () => {
    const w = world();
    signIn();
    expect((await settle(w.transport.get('/orders', { auth: 'bearer', replay: 'never' }))).error.code).toBe('TOKEN_EXPIRED');
    expect(w.calls).toHaveLength(1);
    expect(w.refreshSession).not.toHaveBeenCalled();

    for (const bad of ['always', true, 'idempotent']) {
      expect((await settle(w.transport.get('/orders', { auth: 'bearer', replay: bad }))).error.code, String(bad)).toBe('INVALID_REQUEST');
    }
    expect((await settle(w.transport.get('/orders', { auth: 'none', replay: 'never' }))).error.code).toBe('INVALID_REQUEST');
    expect(w.calls).toHaveLength(1);

    const pending = w.transport.get('/orders', { auth: 'bearer', replay: 'safe' });
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalled());
    finishRefresh(w);
    expect((await pending).data.token).toBe('token-two');
  });

  it('a public request that is told TOKEN_EXPIRED is not refreshed', async () => {
    const w = world();
    signIn();
    w.expiredTokens.add('token-one');
    const outcome = await settle(w.transport.get('/orders', { auth: 'none', headers: { Authorization: 'Bearer token-one' } }));
    expect(outcome.error.code).toBe('TOKEN_EXPIRED');
    expect(w.refreshSession).not.toHaveBeenCalled();
  });

  it('a request that carried no token (nobody signed in) is not refreshed even if the answer says TOKEN_EXPIRED', async () => {
    const w = world({ intercept: () => envelope('TOKEN_EXPIRED', 401) });
    store().markAnonymous();
    expect((await settle(w.transport.get('/orders', { auth: 'bearer' }))).error.code).toBe('TOKEN_EXPIRED');
    expect(w.calls).toHaveLength(1);
    expect(w.refreshSession).not.toHaveBeenCalled();
  });
});

describe('errors that are not "the token expired" start nothing', () => {
  it.each([
    ['TOKEN_INVALID', () => envelope('TOKEN_INVALID', 401)],
    ['SESSION_ENDED', () => envelope('SESSION_ENDED', 401)],
    ['AUTH_REQUIRED', () => envelope('AUTH_REQUIRED', 401)],
    ['an unknown 401 code', () => envelope('SOMETHING_ELSE', 401)],
    ['a 401 that is not JSON', () => new Response('<html>nope</html>', { status: 401, headers: { 'Content-Type': 'text/html' } })],
    ['HTTP 403', () => envelope('FORBIDDEN', 403)],
    ['HTTP 500', () => envelope('INTERNAL_ERROR', 500)],
    ['HTTP 503', () => envelope('DATABASE_BUSY', 503)],
    ['a TOKEN_EXPIRED code with another status', () => envelope('TOKEN_EXPIRED', 403)],
    ['a network failure', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('%s: the error is returned and nothing is refreshed or replayed', async (_label, answer) => {
    const w = world({ intercept: answer });
    signIn();
    const outcome = await settle(w.transport.get('/orders', { auth: 'bearer' }));
    expect(outcome.ok).toBe(false);
    expect(w.calls).toHaveLength(1);
    expect(w.refreshSession).not.toHaveBeenCalled();
    expect(store().accessToken).toBe('token-one');
  });

  it('a timeout', async () => {
    const w = world({ intercept: (call) => new Promise((_resolve, reject) => call.init.signal.addEventListener('abort', () => reject(call.init.signal.reason), { once: true })) });
    signIn();
    const outcome = await settle(w.transport.get('/orders', { auth: 'bearer', timeoutMs: 20 }));
    expect(outcome.error.code).toBe('REQUEST_TIMEOUT');
    expect(w.refreshSession).not.toHaveBeenCalled();
    expect(w.calls).toHaveLength(1);
  });

  it('an abort of the first request', async () => {
    const w = world({ intercept: (call) => new Promise((_resolve, reject) => call.init.signal.addEventListener('abort', () => reject(call.init.signal.reason), { once: true })) });
    signIn();
    const controller = new AbortController();
    const pending = settle(w.transport.get('/orders', { auth: 'bearer', signal: controller.signal }));
    await vi.waitFor(() => expect(w.calls).toHaveLength(1));
    controller.abort();
    expect((await pending).error.code).toBe('REQUEST_ABORTED');
    expect(w.refreshSession).not.toHaveBeenCalled();
  });
});

describe('when the refresh fails', () => {
  const failures = [
    ['REFRESH_TOKEN_INVALID', () => new AppError('x', { code: 'REFRESH_TOKEN_INVALID', status: 401 })],
    ['REFRESH_TOKEN_REUSED', () => new AppError('x', { code: 'REFRESH_TOKEN_REUSED', status: 401 })],
    ['SESSION_EXPIRED', () => new AppError('x', { code: 'SESSION_EXPIRED', status: 401 })],
    ['REFRESH_LOCK_UNAVAILABLE', () => new AppError('x', { code: 'REFRESH_LOCK_UNAVAILABLE' })],
    ['HTTP 500', () => new AppError('x', { code: 'INTERNAL_ERROR', status: 500 })],
    ['a network failure', () => new AppError('x', { code: ERROR_CODES.NETWORK_ERROR })],
    ['a timeout', () => new AppError('x', { code: ERROR_CODES.REQUEST_TIMEOUT })],
    ['an abort', () => new AppError('x', { code: ERROR_CODES.REQUEST_ABORTED })],
  ];

  it.each(failures)('%s: every caller gets the refresh\'s own error, nothing is replayed, the store is not touched', async (_label, make) => {
    const w = world();
    signIn();
    const before = { ...store() };
    const pending = Array.from({ length: 5 }, (_, n) => settle(w.transport.get(`/orders/${n + 1}`, { auth: 'bearer' })));
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalledTimes(1));
    const error = make();
    w.refreshes[0].reject(error);
    const outcomes = await Promise.all(pending);

    for (const outcome of outcomes) {
      expect(outcome.ok).toBe(false);
      expect(outcome.error).toBe(error); // the same object: not TOKEN_EXPIRED, not wrapped
    }
    expect(w.calls).toHaveLength(5); // only the first attempts: no replay
    expect(w.refreshFn).toHaveBeenCalledTimes(1);
    for (const key of ['status', 'accessToken', 'generation', 'user', 'sessionExpiresAt', 'accessTokenExpiresAt']) expect(store()[key], key).toBe(before[key]);
  });

  it('a failed refresh does not block the next call: it starts a new refresh', async () => {
    const w = world();
    signIn();
    const first = settle(w.transport.get('/orders', { auth: 'bearer' }));
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalledTimes(1));
    w.refreshes[0].reject(new AppError('x', { code: 'INTERNAL_ERROR', status: 500 }));
    expect((await first).error.code).toBe('INTERNAL_ERROR');
    const second = w.transport.get('/orders', { auth: 'bearer' });
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalledTimes(2));
    finishRefresh(w, 1);
    expect((await second).data.token).toBe('token-two');
  });
});

describe('generation protection', () => {
  it('logout while the first request is on the wire: no refresh, no replay, REQUEST_ABORTED', async () => {
    const gate = deferred();
    const w = world({ intercept: async () => { await gate.promise; return envelope('TOKEN_EXPIRED', 401); } });
    signIn(CUSTOMER, 'token-one');
    const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
    await vi.waitFor(() => expect(w.calls).toHaveLength(1));
    store().clearSession();
    gate.resolve();
    const outcome = await pending;
    expect(outcome.error.code).toBe('REQUEST_ABORTED');
    expect(w.refreshSession).not.toHaveBeenCalled();
    expect(w.calls).toHaveLength(1);
    expect(store().status).toBe('anonymous');
  });

  it('another account signs in while the first request is on the wire: nobody else\'s session is refreshed and its token is never used', async () => {
    const gate = deferred();
    const w = world({ intercept: async (call) => { if (bearerOf(call) === 'Bearer token-of-a') { await gate.promise; } return undefined; }, expired: ['token-of-a'] });
    signIn(CUSTOMER, 'token-of-a');
    const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
    await vi.waitFor(() => expect(w.calls).toHaveLength(1));
    store().clearSession();
    signIn(STAFF, 'token-of-b');
    gate.resolve();
    expect((await pending).error.code).toBe('REQUEST_ABORTED');
    expect(w.refreshFn).not.toHaveBeenCalled();
    expect(w.calls.map(bearerOf)).toEqual(['Bearer token-of-a']); // token-of-b was never sent for A's request
    expect(store()).toMatchObject({ status: 'authenticated', accessToken: 'token-of-b' });
  });

  it('the generation changes while the refresh is running: no replay, and the new session keeps its token', async () => {
    const w = world();
    signIn(CUSTOMER, 'token-one');
    const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalledTimes(1));
    store().clearSession();
    signIn(STAFF, 'token-of-b');
    finishRefresh(w, 0, 'late-token-of-a');
    expect((await pending).error.code).toBe('REQUEST_ABORTED');
    expect(w.calls).toHaveLength(1); // no replay
    expect(store().accessToken).toBe('token-of-b');
    expect(store().user.username).toBe('sinta_ops');
  });

  it('the refresh answered but the session was cleared in the meantime: nothing is replayed', async () => {
    const w = world();
    signIn();
    const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalled());
    store().clearSession();
    finishRefresh(w);
    expect((await pending).error.code).toBe('REQUEST_ABORTED');
    expect(w.calls).toHaveLength(1);
    expect(store()).toMatchObject({ status: 'anonymous', accessToken: null });
  });
});

describe('generation protection: before and after the refresh starts', () => {
  // A. the generation changes BEFORE a refresh is started (the first answer arrives after the session changed)
  describe('A. before the refresh', () => {
    it('logout: no refresh, no replay, REQUEST_ABORTED', async () => {
      const gate = deferred();
      const w = world({ intercept: async () => { await gate.promise; return envelope('TOKEN_EXPIRED', 401); } });
      signIn(CUSTOMER, 'token-of-a');
      const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
      await vi.waitFor(() => expect(w.calls).toHaveLength(1));
      store().clearSession();
      gate.resolve();
      const outcome = await pending;
      expect(outcome.error.code).toBe('REQUEST_ABORTED');
      expect(outcome.error.outcomeUncertain).toBe(false);
      expect(w.refreshSession).not.toHaveBeenCalled();
      expect(w.refreshFn).not.toHaveBeenCalled();
      expect(w.calls).toHaveLength(1);
      expect(store()).toMatchObject({ status: 'anonymous', accessToken: null, user: null });
    });

    it('another account signs in: the new session is NOT refreshed and its token is never used for the old request', async () => {
      const gate = deferred();
      const w = world({ expired: ['token-of-a'], intercept: async (call) => { if (bearerOf(call) === 'Bearer token-of-a') await gate.promise; return undefined; } });
      signIn(CUSTOMER, 'token-of-a');
      const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
      await vi.waitFor(() => expect(w.calls).toHaveLength(1));
      store().clearSession();
      signIn(STAFF, 'token-of-b');
      const stateOfB = { ...store() };
      gate.resolve();
      expect((await pending).error.code).toBe('REQUEST_ABORTED');
      expect(w.refreshSession).not.toHaveBeenCalled();
      expect(w.calls.map(bearerOf)).toEqual(['Bearer token-of-a']);
      expect(store()).toMatchObject({ status: 'authenticated', accessToken: 'token-of-b', generation: stateOfB.generation });
      expect(store().user.username).toBe('sinta_ops');
    });

    it('the same person signs in again with the very same token text: still another generation, so no refresh', async () => {
      const gate = deferred();
      const w = world({ intercept: async () => { await gate.promise; return envelope('TOKEN_EXPIRED', 401); } });
      signIn(CUSTOMER, 'token-one');
      const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
      await vi.waitFor(() => expect(w.calls).toHaveLength(1));
      store().clearSession();
      signIn(CUSTOMER, 'token-one'); // same user, same token, new generation: only the generation tells them apart
      gate.resolve();
      expect((await pending).error.code).toBe('REQUEST_ABORTED');
      expect(w.refreshSession).not.toHaveBeenCalled();
      expect(w.calls).toHaveLength(1);
    });
  });

  // B. the generation changes AFTER the refresh started and BEFORE the replay
  describe('B. after the refresh started, before the replay', () => {
    it('logout: the old refresh does not bring the session back, nothing is replayed', async () => {
      const w = world();
      signIn(CUSTOMER, 'token-one');
      const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
      await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalledTimes(1));
      store().clearSession();
      finishRefresh(w, 0, 'late-token-of-a');
      expect((await pending).error.code).toBe('REQUEST_ABORTED');
      expect(w.calls).toHaveLength(1);
      expect(store()).toMatchObject({ status: 'anonymous', accessToken: null, user: null });
    });

    it('another account signs in: its token and profile stay, and the late token of the old session is nowhere', async () => {
      const w = world();
      signIn(CUSTOMER, 'token-one');
      const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
      await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalledTimes(1));
      store().clearSession();
      signIn(STAFF, 'token-of-b');
      const stateOfB = { ...store() };
      finishRefresh(w, 0, 'late-token-of-a');
      expect((await pending).error.code).toBe('REQUEST_ABORTED');
      expect(w.calls).toHaveLength(1); // no replay: neither with the late token nor with the token of B
      expect(w.calls.map(bearerOf)).not.toContain('Bearer token-of-b');
      expect(w.calls.map(bearerOf)).not.toContain('Bearer late-token-of-a');
      expect(store()).toMatchObject({ status: 'authenticated', accessToken: 'token-of-b', generation: stateOfB.generation });
      expect(store().user.username).toBe('sinta_ops');
      expect(store().accessTokenExpiresAt).toBe(stateOfB.accessTokenExpiresAt);
    });

    it('the same person signs in again while the refresh runs: the late token is refused by the store and nothing is replayed', async () => {
      const w = world();
      signIn(CUSTOMER, 'token-one');
      const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
      await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalledTimes(1));
      store().clearSession();
      signIn(CUSTOMER, 'token-of-the-new-session');
      finishRefresh(w, 0, 'late-token-of-the-old-session');
      expect((await pending).error.code).toBe('REQUEST_ABORTED');
      expect(w.calls).toHaveLength(1);
      expect(store().accessToken).toBe('token-of-the-new-session');
    });
  });

  // The two protections inside the transport, each shown ALONE (both stay: neither is removed because the other works).
  describe('each layer on its own', () => {
    /** A getAuth whose answers are scripted by call number, so the test chooses exactly WHEN the generation moves. */
    function scripted(plan) {
      let calls = 0;
      return { getAuth: () => { calls += 1; return plan(calls); }, calls: () => calls };
    }
    const snapshot = (generation, token = 'token-one') => ({ status: 'authenticated', accessToken: token, generation });
    const makeClient = (answers) => {
      const sent = [];
      const send = async (path, options) => {
        sent.push(new Headers(options.headers).get('Authorization'));
        const next = answers.shift();
        if (next instanceof Error) throw next;
        return next;
      };
      return { sent, client: { request: send, get: send, post() {}, put() {}, patch() {}, delete() {} } };
    };
    const expired = () => new AppError('x', { code: 'TOKEN_EXPIRED', status: 401 });

    it('layer 1 (checked before asking for a refresh): the generation moved but the token text is the same, so only the generation can stop the refresh', async () => {
      // call 1 = first attempt (generation 1), call 2 = the check before the refresh: generation 2 with the SAME token
      const { getAuth } = scripted((n) => (n === 1 ? snapshot(1) : snapshot(2)));
      const { sent, client } = makeClient([expired()]);
      const refreshSession = vi.fn();
      const transport = createAuthTransport({ client, getAuth, refreshSession });
      expect((await settle(transport.get('/a', { auth: 'bearer' }))).error.code).toBe('REQUEST_ABORTED');
      expect(refreshSession).not.toHaveBeenCalled();
      expect(sent).toHaveLength(1);
    });

    it('layer 2 (enforced again when the replay is built): the generation moves only after the refresh, and the replay is still not sent', async () => {
      // calls: 1 first attempt, 2 and 3 the checks before the refresh (same session, same old token), 4 the check after it (new token),
      // 5 the replay being built: only here the generation has moved
      const { getAuth, calls } = scripted((n) => (n <= 3 ? snapshot(1, 'token-one') : n === 4 ? snapshot(1, 'token-two') : snapshot(2, 'token-of-b')));
      const { sent, client } = makeClient([expired(), { data: { ok: true }, status: 200 }]);
      const refreshSession = vi.fn(async () => ({ status: 'refreshed' }));
      const transport = createAuthTransport({ client, getAuth, refreshSession });
      const outcome = await settle(transport.get('/a', { auth: 'bearer' }));
      expect(outcome.error.code).toBe('REQUEST_ABORTED');
      expect(refreshSession).toHaveBeenCalledTimes(1);
      expect(calls()).toBe(5);
      expect(sent).toHaveLength(1); // the replay was never sent, and token-of-b was never used
    });

    it('with both layers and nothing moving, the refresh is asked and the replay is sent with the new token and the first generation', async () => {
      const { getAuth } = scripted((n) => (n <= 3 ? snapshot(1, 'token-one') : snapshot(1, 'token-two')));
      const { sent, client } = makeClient([expired(), { data: { ok: true }, status: 200 }]);
      const refreshSession = vi.fn(async () => ({ status: 'refreshed' }));
      const transport = createAuthTransport({ client, getAuth, refreshSession });
      expect((await transport.get('/a', { auth: 'bearer' })).data).toEqual({ ok: true });
      expect(refreshSession).toHaveBeenCalledTimes(1);
      expect(sent).toEqual(['Bearer token-one', 'Bearer token-two']);
    });
  });
});

describe('AbortSignal', () => {
  it('abort while waiting for the refresh: that caller gets REQUEST_ABORTED, the refresh goes on for the others, and no replay is sent for the one who left', async () => {
    const w = world();
    signIn();
    const controller = new AbortController();
    const impatient = settle(w.transport.get('/orders/1', { auth: 'bearer', signal: controller.signal }));
    const patient = w.transport.get('/orders/2', { auth: 'bearer' });
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(w.calls).toHaveLength(2));
    controller.abort();
    expect((await impatient).error.code).toBe('REQUEST_ABORTED');
    expect(w.refreshFn).toHaveBeenCalledTimes(1);
    finishRefresh(w);
    expect((await patient).data.token).toBe('token-two');
    expect(w.calls).toHaveLength(3); // 2 first attempts + 1 replay (the patient one)
    expect(w.calls[2].url).toBe('/api/v1/orders/2');
  });

  it('abort after the refresh succeeded but before the replay: nothing is sent', async () => {
    const w = world();
    signIn();
    const controller = new AbortController();
    const pending = settle(w.transport.get('/orders', { auth: 'bearer', signal: controller.signal }));
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalled());
    controller.abort();
    finishRefresh(w);
    expect((await pending).error.code).toBe('REQUEST_ABORTED');
    expect(w.calls).toHaveLength(1);
  });

  it('abort during the replay stops it, and the signal of the caller was the one the replay got', async () => {
    const replayStarted = deferred();
    const w = world({
      intercept: (call) => {
        if (bearerOf(call) !== 'Bearer token-two') return undefined;
        replayStarted.resolve(call.init.signal);
        return new Promise((_resolve, reject) => call.init.signal.addEventListener('abort', () => reject(call.init.signal.reason), { once: true }));
      },
    });
    signIn();
    const controller = new AbortController();
    const pending = settle(w.transport.get('/orders', { auth: 'bearer', signal: controller.signal }));
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalled());
    finishRefresh(w);
    const replaySignal = await replayStarted.promise;
    expect(replaySignal.aborted).toBe(false);
    controller.abort();
    expect((await pending).error.code).toBe('REQUEST_ABORTED');
    expect(replaySignal.aborted).toBe(true);
    expect(w.calls).toHaveLength(2);
  });

  it('an already aborted signal sends nothing at all', async () => {
    const w = world();
    signIn();
    const controller = new AbortController();
    controller.abort();
    expect((await settle(w.transport.get('/orders', { auth: 'bearer', signal: controller.signal }))).error.code).toBe('REQUEST_ABORTED');
    expect(w.fetch).not.toHaveBeenCalled();
    expect(w.refreshSession).not.toHaveBeenCalled();
  });
});

describe('secrets', () => {
  it('no token in the console, storage, cookie or window, and none in the error of a failed refresh', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
    const windowKeys = Object.keys(window);
    const w = world();
    signIn(CUSTOMER, 'token-one');
    const pending = settle(w.transport.get('/orders', { auth: 'bearer' }));
    await vi.waitFor(() => expect(w.refreshFn).toHaveBeenCalled());
    w.refreshes[0].reject(new AppError('refresh failed', { code: 'REFRESH_TOKEN_INVALID', status: 401 }));
    const { error } = await pending;
    expect(JSON.stringify({ message: error.message, code: error.code })).not.toContain('token-one');
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(document.cookie).toBe('');
    expect(Object.keys(window)).toEqual(windowKeys);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
// The real composition (authServices.js): the mock API, the real client, transport, coordinator, lock and store; and two tabs.
describe('with the mock API and the real composition', () => {
  setupMockServer();
  let locks;
  let restoreLocks;
  beforeEach(() => {
    vi.stubEnv('VITE_API_MODE', 'mock');
    mockAuth.resetAuthMock({ now: Date.now() });
    locks = createFakeLockManager();
    restoreLocks = installLocks(locks);
  });
  afterEach(() => {
    restoreLocks();
    vi.unstubAllEnvs();
  });

  async function openTab() {
    vi.resetModules();
    const [{ useAuthStore: tabStore }, services] = await Promise.all([import('../stores/useAuthStore.js'), import('./authServices.js')]);
    return { store: tabStore, state: () => tabStore.getState(), api: services.getAuthApi(), transport: services.getAuthTransport() };
  }
  async function signInTabs(tabs) {
    const response = await fetch('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'raka_demo', password: MOCK_ONLY_SIGN_IN_PHRASE, clientType: 'WEB' }),
    });
    const { accessToken } = await response.json();
    for (const tab of tabs) tab.state().setSession(sessionOf(CUSTOMER, { accessToken }));
    return accessToken;
  }
  function watch() {
    const seen = [];
    let inFlight = 0;
    let mostRefreshesAtOnce = 0;
    const path = (request) => new URL(request.url).pathname;
    const onStart = ({ request }) => {
      seen.push({ method: request.method, path: path(request), bearer: request.headers.get('authorization') });
      if (path(request) === '/api/v1/auth/refresh') {
        inFlight += 1;
        mostRefreshesAtOnce = Math.max(mostRefreshesAtOnce, inFlight);
      }
    };
    const onEnd = ({ request }) => {
      if (path(request) === '/api/v1/auth/refresh') inFlight -= 1;
    };
    server.events.on('request:start', onStart);
    server.events.on('request:end', onEnd);
    return {
      seen,
      count: (p, method) => seen.filter((entry) => entry.path === p && (method === undefined || entry.method === method)).length,
      get mostRefreshesAtOnce() {
        return mostRefreshesAtOnce;
      },
      stop: () => {
        server.events.removeListener('request:start', onStart);
        server.events.removeListener('request:end', onEnd);
      },
    };
  }

  it('GET /me waits for verification under the lock, then replays once', async () => {
    const tab = await openTab();
    const first = await signInTabs([tab]);
    const previousProfile = tab.state().user;
    const originalCookie = mockAuth.readRefreshCookie();
    mockAuth.authClock.advance(900_000);
    const verifying = deferred();
    const resume = deferred();
    server.use(http.get('*/api/v1/me', async ({ request }) => {
      if (request.headers.get('Authorization') === 'Bearer ' + first) return undefined;
      verifying.resolve();
      await resume.promise;
      return undefined;
    }, { once: false }));
    const watcher = watch();
    const read = settle(tab.api.me());
    try {
      await Promise.race([verifying.promise, read.then(() => { throw new Error('Read finished before verification.'); })]);
      expect(tab.state().accessToken).toBe(first);
      expect(locks.holder(REFRESH_LOCK_NAME)).not.toBeNull();
      const rotated = mockAuth.readRefreshCookie();
      expect(rotated).not.toBe(originalCookie);
      resume.resolve();
      expect(await read).toMatchObject({ ok: true, value: { userId: CUSTOMER.userId } });
      expect(mockAuth.readRefreshCookie()).toBe(rotated);
      expect(tab.state().user).toBe(previousProfile);
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
      expect(watcher.seen.map((entry) => `${entry.method} ${entry.path}`)).toEqual(['GET /api/v1/me', 'POST /api/v1/auth/refresh', 'GET /api/v1/me', 'GET /api/v1/me']);
      expect(watcher.seen[0].bearer).toBe(`Bearer ${first}`);
      expect(watcher.seen[1].bearer).toBeNull(); // the refresh is public: the cookie, not a token
      expect(tab.state().accessToken).not.toBe(first);
      expect(watcher.seen.slice(2).map(entry => entry.bearer)).toEqual(Array(2).fill(`Bearer ${tab.state().accessToken}`));
      expect(mockAuth.getSession(1).status).toBe('ACTIVE');
    } finally {
      resume.resolve();
      watcher.stop();
    }
  });

  it('a different /me identity cannot update the store, replay the read, or trigger logout', async () => {
    const [tab, secondTab] = [await openTab(), await openTab()];
    await signInTabs([tab]);
    mockAuth.authClock.advance(900_000);
    const login = await secondTab.api.login({ username: 'sinta_ops', password: MOCK_ONLY_SIGN_IN_PHRASE });
    const otherSession = await secondTab.api.verifyCode({ challengeId: login.challenge.challengeId, code: '424242' });
    secondTab.state().setSession(otherSession);
    const watcher = watch();
    try {
      await expect(tab.api.me()).rejects.toMatchObject({ code: 'REFRESH_USER_MISMATCH' });
      expect(tab.state()).toMatchObject({
        status: 'anonymous', accessToken: null, user: null, sessionNotice: { reason: 'REFRESH_USER_MISMATCH' },
      });
      expect(watcher.seen.map(({ path }) => path)).toEqual(['/api/v1/me', '/api/v1/auth/refresh', '/api/v1/me']);
      expect(mockAuth.getSession(1).status).toBe('ACTIVE');
      expect(mockAuth.getSession(2).status).toBe('ACTIVE');
      expect(secondTab.state().accessToken).toBe(otherSession.accessToken);
    } finally {
      watcher.stop();
    }
  });

  it('R4 retries only verification when the next GET requests a refresh', async () => {
    const tab = await openTab();
    const first = await signInTabs([tab]);
    mockAuth.authClock.advance(900_000);
    let failed = false;
    server.use(http.get('*/api/v1/me', ({ request }) => {
      if (!failed && request.headers.get('Authorization') !== 'Bearer ' + first) {
        failed = true;
        return HttpResponse.error();
      }
      return undefined;
    }));
    const watcher = watch();
    try {
      await expect(tab.api.me()).rejects.toMatchObject({ code: 'NETWORK_ERROR', outcomeUncertain: false });
      expect(tab.state().accessToken).toBe(first);
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
      const rotated = mockAuth.readRefreshCookie();
      const second = await Promise.all([tab.api.me(), tab.api.me()]);
      expect(second.map(user => user.userId)).toEqual([CUSTOMER.userId, CUSTOMER.userId]);
      expect(watcher.count('/api/v1/auth/refresh')).toBe(1);
      expect(watcher.seen.filter(({ bearer }) => bearer === 'Bearer ' + tab.state().accessToken)).toHaveLength(4);
      expect(mockAuth.readRefreshCookie()).toBe(rotated);
      expect(localStorage.length + sessionStorage.length).toBe(0);
    } finally {
      watcher.stop();
    }
  });

  it('10 reads at once: one refresh request reaches the server, and every read replays once', async () => {
    const tab = await openTab();
    await signInTabs([tab]);
    mockAuth.authClock.advance(900_000);
    const watcher = watch();
    try {
      const results = await Promise.all(Array.from({ length: 10 }, () => settle(tab.api.me())));
      expect(results.every((result) => result.ok && result.value.userId === CUSTOMER.userId)).toBe(true);
      expect(watcher.count('/api/v1/auth/refresh')).toBe(1);
      expect(watcher.count('/api/v1/me')).toBe(21); // ten reads, one verification, ten replays
      expect(mockAuth.getSession(1).status).toBe('ACTIVE');
    } finally {
      watcher.stop();
    }
  });

  it('a business read goes through the same path (a handler that refuses an expired token)', async () => {
    const tab = await openTab();
    await signInTabs([tab]);
    mockAuth.authClock.advance(900_000);
    server.use(
      http.get('*/api/v1/accounts', ({ request }) => {
        const token = request.headers.get('authorization')?.replace('Bearer ', '') ?? '';
        const found = mockAuth.lookupAccessToken(token);
        if (found.status === 'EXPIRED') return HttpResponse.json({ error: { code: 'TOKEN_EXPIRED', message: 'x', details: [], requestId: 'r' } }, { status: 401 });
        return HttpResponse.json({ data: [], tokenWas: found.status });
      }),
    );
    const watcher = watch();
    try {
      await expect(tab.transport.get('/accounts', { auth: 'bearer' })).resolves.toMatchObject({ data: { tokenWas: 'VALID' } });
      expect(watcher.seen.map((entry) => entry.path)).toEqual(['/api/v1/accounts', '/api/v1/auth/refresh', '/api/v1/me', '/api/v1/accounts']);
    } finally {
      watcher.stop();
    }
  });

  it('logout with an expired token is NOT refreshed or replayed (a write): the error comes back and the cookie is untouched', async () => {
    const tab = await openTab();
    await signInTabs([tab]);
    mockAuth.authClock.advance(900_000);
    const cookie = mockAuth.readRefreshCookie();
    const watcher = watch();
    try {
      // The raw logout contract remains available to internal code holding the shared lock.
      const [{ appLock }, { createAuthApi }, { getBaseTransport }] = await Promise.all([
        import('./authRefreshSetup.js'), import('./authApi.js'), import('./authTransportSetup.js'),
      ]);
      const core = createAuthApi(getBaseTransport());
      const outcome = await settle(appLock.runExclusive(() => core.logout(), { operation: 'logout' }));
      expect(outcome.error).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
      expect(watcher.seen).toHaveLength(1);
      expect(mockAuth.readRefreshCookie()).toBe(cookie);
      expect(tab.state()).toMatchObject({ status: 'authenticated', sessionNotice: null });
    } finally {
      watcher.stop();
    }
  });

  it.each(['/auth/login', '/auth/login/verify', '/auth/refresh', '/auth/logout', '/AUTH/./LOGOUT/'])(
    'app HTTP transport refuses to bypass coordination for %s', async (path) => {
      const tab = await openTab();
      const watcher = watch();
      try {
        await expect(tab.transport.post(path, {}, { auth: 'none' })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
        await expect(tab.transport.request('post', path, { auth: 'none' })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
        expect(watcher.seen).toEqual([]);
      } finally {
        watcher.stop();
      }
    },
  );

  it('a POST to a business route with a key is not replayed either', async () => {
    const tab = await openTab();
    await signInTabs([tab]);
    mockAuth.authClock.advance(900_000);
    let hits = 0;
    server.use(
      http.post('*/api/v1/orders', ({ request }) => {
        hits += 1;
        const found = mockAuth.lookupAccessToken(request.headers.get('authorization')?.replace('Bearer ', '') ?? '');
        return found.status === 'EXPIRED' ? HttpResponse.json({ error: { code: 'TOKEN_EXPIRED', message: 'x', details: [], requestId: 'r' } }, { status: 401 }) : HttpResponse.json({ ok: true }, { status: 201 });
      }),
    );
    const watcher = watch();
    try {
      const outcome = await settle(tab.transport.post('/orders', { qty: 1 }, { auth: 'bearer', headers: { 'Idempotency-Key': '3f8f0a52-6d6c-4a58-9d0c-2f2a2c3d4e5f' } }));
      expect(outcome.error.code).toBe('TOKEN_EXPIRED');
      expect(hits).toBe(1);
      expect(watcher.count('/api/v1/auth/refresh')).toBe(0);
    } finally {
      watcher.stop();
    }
  });

  it.each([
    ['REFRESH_TOKEN_INVALID (no cookie)', () => mockAuth.clearRefreshCookie(), 'REFRESH_TOKEN_INVALID'],
    ['HTTP 500 from the refresh', () => server.use(http.post('*/api/v1/auth/refresh', () => HttpResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'x', details: [], requestId: 'r' } }, { status: 500 }), { once: true })), 'INTERNAL_ERROR'],
    ['a network failure of the refresh', () => server.use(http.post('*/api/v1/auth/refresh', () => HttpResponse.error(), { once: true })), 'NETWORK_ERROR'],
  ])('%s: the caller gets that error, and /me is not replayed', async (_label, arrange, expected) => {
    const tab = await openTab();
    await signInTabs([tab]);
    mockAuth.authClock.advance(900_000);
    arrange();
    const before = { token: tab.state().accessToken, generation: tab.state().generation, status: tab.state().status };
    const watcher = watch();
    try {
      const outcome = await settle(tab.api.me());
      expect(outcome.error.code).toBe(expected);
      expect(watcher.count('/api/v1/me')).toBe(1);
      if (expected === 'REFRESH_TOKEN_INVALID') {
        expect(tab.state()).toMatchObject({ status: 'anonymous', accessToken: null, generation: before.generation + 1, sessionNotice: { reason: expected } });
      } else {
        expect(tab.state()).toMatchObject({ status: before.status, accessToken: before.token, generation: before.generation, sessionNotice: null });
        await expect(tab.api.me()).rejects.toMatchObject({ code: expected });
        expect(watcher.count('/api/v1/auth/refresh')).toBe(1);
      }
    } finally {
      watcher.stop();
    }
  });

  it('a shared definitive refresh failure terminates one generation exactly once', async () => {
    const tab = await openTab();
    await signInTabs([tab]);
    mockAuth.authClock.advance(900_000);
    mockAuth.clearRefreshCookie();
    const notices = [];
    const stop = tab.store.subscribe((state) => notices.push(state.sessionNotice));
    const before = tab.state().generation;
    try {
      const errors = await Promise.all([settle(tab.api.me()), settle(tab.api.me())]);
      expect(errors.map(({ error }) => error.code)).toEqual(['REFRESH_TOKEN_INVALID', 'REFRESH_TOKEN_INVALID']);
      expect(notices).toEqual([expect.objectContaining({ reason: 'REFRESH_TOKEN_INVALID' })]);
      expect(tab.state().generation).toBe(before + 1);
    } finally {
      stop();
    }
  });

  it('a second TOKEN_EXPIRED on the single GET replay ends the local session', async () => {
    const tab = await openTab();
    await signInTabs([tab]);
    server.use(http.get('*/api/v1/accounts', () => envelope('TOKEN_EXPIRED', 401)));
    const watcher = watch();
    try {
      await expect(tab.transport.get('/accounts', { auth: 'bearer' })).rejects.toMatchObject({ code: 'TOKEN_EXPIRED' });
      expect(tab.state()).toMatchObject({ status: 'anonymous', sessionNotice: { reason: 'TOKEN_EXPIRED' } });
      expect(watcher.seen.map(({ path }) => path)).toEqual(['/api/v1/accounts', '/api/v1/auth/refresh', '/api/v1/me', '/api/v1/accounts']);
      expect(mockAuth.getSession(1).status).toBe('ACTIVE');
    } finally {
      watcher.stop();
    }
  });

  it.each([
    ['explicit Authorization', { auth: 'bearer', headers: { Authorization: 'Bearer other-token' } }, 'TOKEN_INVALID', 401],
    ['public call', { auth: 'none' }, 'SESSION_ENDED', 401],
    ['ordinary forbidden', { auth: 'bearer' }, 'FORBIDDEN', 403],
    ['caller abort', { auth: 'bearer', signal: AbortSignal.abort() }, 'REQUEST_ABORTED', 401],
    ['write token expiration', { auth: 'bearer' }, 'TOKEN_EXPIRED', 401],
  ])('%s preserves the app session', async (_label, options, code, status) => {
    const tab = await openTab();
    const token = await signInTabs([tab]);
    server.use(http.post('*/api/v1/accounts', () => envelope(code, status)));
    await expect(tab.transport.post('/accounts', {}, options)).rejects.toMatchObject({ code });
    expect(tab.state()).toMatchObject({ status: 'authenticated', accessToken: token, sessionNotice: null });
  });

  it.each(['TOKEN_INVALID', 'AUTH_REQUIRED', 'SESSION_ENDED'])('direct 401 %s with the app token ends the session', async (code) => {
    const tab = await openTab();
    await signInTabs([tab]);
    server.use(http.get('*/api/v1/accounts', () => envelope(code, 401)));
    await expect(tab.transport.get('/accounts', { auth: 'bearer' })).rejects.toMatchObject({ code });
    expect(tab.state()).toMatchObject({ status: 'anonymous', sessionNotice: { reason: code } });
  });

  it('an in-flight response from generation A cannot terminate generation B', async () => {
    const tab = await openTab();
    await signInTabs([tab]);
    const started = deferred();
    const respond = deferred();
    server.use(http.get('*/api/v1/accounts', async () => {
      started.resolve();
      await respond.promise;
      return envelope('SESSION_ENDED', 401);
    }));
    const read = settle(tab.transport.get('/accounts', { auth: 'bearer' }));
    await started.promise;
    tab.state().setSession(sessionOf(STAFF, { accessToken: 'new-session' }));
    respond.resolve();
    expect((await read).error.code).toBe('SESSION_ENDED');
    expect(tab.state()).toMatchObject({ status: 'authenticated', accessToken: 'new-session', sessionNotice: null });
  });

  it('REFRESH_TOKEN_REUSED and SESSION_EXPIRED come through unchanged', async () => {
    const tab = await openTab();
    await signInTabs([tab]);
    const stale = mockAuth.readRefreshCookie();
    await fetch('/api/v1/auth/refresh', { method: 'POST' });
    mockAuth.setRefreshCookie(stale);
    mockAuth.authClock.advance(900_000);
    expect((await settle(tab.api.me())).error.code).toBe('REFRESH_TOKEN_REUSED');

    mockAuth.resetAuthMock({ now: Date.now() });
    const tab2 = await openTab();
    await signInTabs([tab2]);
    mockAuth.authClock.advance(7 * 24 * 3600 * 1000);
    expect((await settle(tab2.api.me())).error.code).toBe('SESSION_EXPIRED');
  });

  it('without Web Locks: REFRESH_LOCK_UNAVAILABLE reaches the caller, only the first /me is sent, and the cookie is not spent', async () => {
    const tab = await openTab();
    await signInTabs([tab]);
    mockAuth.authClock.advance(900_000);
    restoreLocks();
    restoreLocks = installLocks(undefined);
    const cookie = mockAuth.readRefreshCookie();
    const watcher = watch();
    try {
      const outcome = await settle(tab.api.me());
      expect(outcome.error.code).toBe('REFRESH_LOCK_UNAVAILABLE');
      expect(watcher.seen.map((entry) => entry.path)).toEqual(['/api/v1/me']);
      expect(mockAuth.readRefreshCookie()).toBe(cookie);
      expect(tab.state()).toMatchObject({ status: 'anonymous', sessionNotice: { reason: 'REFRESH_LOCK_UNAVAILABLE' } });
    } finally {
      watcher.stop();
    }
  });

  it('two tabs whose tokens expired together: refreshes take turns (one lock), both reads replay once, nobody is REUSED', async () => {
    const [a, b] = [await openTab(), await openTab()];
    await signInTabs([a, b]);
    mockAuth.authClock.advance(900_000);
    const watcher = watch();
    try {
      const [fromA, fromB] = await Promise.all([settle(a.api.me()), settle(b.api.me())]);
      expect([fromA.ok, fromB.ok]).toEqual([true, true]);
      expect(watcher.count('/api/v1/auth/refresh')).toBe(2);
      expect(watcher.mostRefreshesAtOnce).toBe(1);
      expect(watcher.count('/api/v1/me')).toBe(6);
      expect(mockAuth.getSession(1).status).toBe('ACTIVE');
      expect(a.state().accessToken).not.toBe(b.state().accessToken);
    } finally {
      watcher.stop();
    }
  });

  it('logout while the refresh waits for the Web Lock: the read ends REQUEST_ABORTED, nothing is sent for the new session', async () => {
    const tab = await openTab();
    await signInTabs([tab]);
    mockAuth.authClock.advance(900_000);
    const release = deferred();
    void locks.request('bions:auth:refresh', () => release.promise); // another tab holds the lock
    const watcher = watch();
    try {
      const pending = settle(tab.api.me());
      await vi.waitFor(() => expect(locks.waiting('bions:auth:refresh')).toBe(1));
      tab.state().clearSession();
      release.resolve();
      expect((await pending).error.code).toBe('REQUEST_ABORTED');
      expect(watcher.count('/api/v1/auth/refresh')).toBe(0);
      expect(watcher.count('/api/v1/me')).toBe(1);
      expect(tab.state().status).toBe('anonymous');
    } finally {
      watcher.stop();
    }
  });
});
