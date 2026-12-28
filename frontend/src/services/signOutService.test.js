// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_ONLY_SIGN_IN_PHRASE } from '../mocks/auth/credentials.js';
import * as mockAuth from '../mocks/auth/index.js';
import { server } from '../mocks/server.js';
import { CUSTOMER, STAFF, sessionOf } from '../test/authFixtures.js';
import { createFakeLockManager, installLocks } from '../test/fakeLocks.js';
import { setupMockServer } from '../test/mockServer.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { getAuthApi, getAuthTransport } from './authServices.js';
import { getRefreshCoordinator } from './authRefreshSetup.js';
import { REFRESH_LOCK_NAME } from './refreshLock.js';
import { SIGN_OUT_MARKER_KEY } from './signOutMarker.js';

setupMockServer();

const refreshPath = '*/api/v1/auth/refresh';
const mePath = '*/api/v1/me';
const logoutPath = '*/api/v1/auth/logout';
const errorResponse = (code, status) => HttpResponse.json({ error: { code, message: 'test error' } }, { status });
const newTokens = {
  tokenType: 'Bearer', accessToken: 'fresh-test-token',
  accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
  refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
};
const credentials = { username: 'raka_demo', password: MOCK_ONLY_SIGN_IN_PHRASE };
const store = () => useAuthStore.getState();
const storedMarker = () => localStorage.getItem(SIGN_OUT_MARKER_KEY);
const seed = (offset = 0) => localStorage.setItem(SIGN_OUT_MARKER_KEY, JSON.stringify({ v: 1, at: new Date(Date.now() + offset).toISOString() }));
const noDispatch = { logoutStarted: false, localCleared: false, serverConfirmed: 'unknown' };

let locks;
let restoreLocks;
let requests;
const watch = ({ request }) => {
  requests.push({ path: new URL(request.url).pathname, auth: request.headers.get('Authorization') });
};

beforeEach(() => {
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  resetAuthStoreForTests();
  localStorage.clear();
  locks = createFakeLockManager();
  restoreLocks = installLocks(locks);
  requests = [];
  server.events.on('request:start', watch);
});

afterEach(() => {
  server.events.removeListener('request:start', watch);
  restoreLocks();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  localStorage.clear();
});

function fakeSession() {
  store().setSession(sessionOf(CUSTOMER));
  server.use(http.post(refreshPath, () => HttpResponse.json(newTokens)), http.get(mePath, () => HttpResponse.json(CUSTOMER)));
  return store();
}

function assertOneLogout() {
  expect(requests.filter(({ path }) => path === '/api/v1/auth/logout')).toHaveLength(1);
  expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
}

describe('signOut composition with real core handlers', () => {
  it('refreshes an active session, verifies the fresh token, writes the marker, logs out once and clears it', async () => {
    const api = getAuthApi();
    const signedIn = await api.login(credentials);
    store().setSession(signedIn.session);
    const firstCookie = mockAuth.readRefreshCookie();
    const initial = store();
    requests.length = 0;
    let refreshedCookie;
    server.use(http.post(logoutPath, () => {
      refreshedCookie = mockAuth.readRefreshCookie();
      expect(locks.holder(REFRESH_LOCK_NAME)).not.toBeNull();
      expect(Object.keys(JSON.parse(storedMarker())).sort()).toEqual(['at', 'v']);
    }, { once: true }));

    expect(await api.signOut()).toEqual({
      logoutStarted: true, serverConfirmed: true, localCleared: true, markerCleanup: { status: 'removed' },
    });
    expect(requests.map(({ path }) => path)).toEqual(['/api/v1/auth/refresh', '/api/v1/me', '/api/v1/auth/logout']);
    expect(requests[0].auth).toBeNull();
    expect(requests[1].auth).not.toBe('Bearer ' + initial.accessToken);
    expect(requests[2].auth).toBe(requests[1].auth);
    expect(refreshedCookie).not.toBe(firstCookie);
    expect(mockAuth.readRefreshCookie()).toBeNull();
    expect(mockAuth.getSession(1).status).toBe('REVOKED');
    expect(store()).toMatchObject({ status: 'anonymous', user: null, accessToken: null, generation: initial.generation + 1, sessionNotice: { reason: 'SIGNED_OUT' } });
    expect(storedMarker()).toBeNull();
    assertOneLogout();
  });

  it('rejects direct logout through application transport', async () => {
    fakeSession();
    const transport = getAuthTransport();
    await expect(transport.post('/auth/logout', undefined, { auth: 'bearer' })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    await expect(transport.request('POST', '/auth/logout', { auth: 'bearer' })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    expect(requests).toEqual([]);
    expect(storedMarker()).toBeNull();
    expect(store().status).toBe('authenticated');
  });

  it('ends only the local session if the fresh cookie identifies another user', async () => {
    const api = getAuthApi();
    store().setSession((await api.login(credentials)).session);
    const challenge = await api.login({ ...credentials, username: 'sinta_ops' });
    await api.verifyCode({ challengeId: challenge.challenge.challengeId, code: '424242' });
    const before = mockAuth.readRefreshCookie();
    requests.length = 0;
    const result = await api.signOut();
    expect(result).toMatchObject({ ...noDispatch, localCleared: true, error: { code: 'REFRESH_USER_MISMATCH' } });
    expect(requests.map(({ path }) => path)).toEqual(['/api/v1/auth/refresh', '/api/v1/me']);
    expect(storedMarker()).toBeNull();
    expect(store().sessionNotice).toMatchObject({ reason: 'REFRESH_USER_MISMATCH' });
    expect(mockAuth.readRefreshCookie()).not.toBe(before);
    expect(mockAuth.getSession(2).status).toBe('ACTIVE');
  });
});

describe('signOut fails before dispatch', () => {
  it.each([
    ['unavailable', undefined],
    ['SecurityError', { request: () => { throw new DOMException('denied', 'SecurityError'); } }],
  ])('%s lock leaves state and marker alone', async (_label, adapter) => {
    const before = fakeSession();
    restoreLocks();
    restoreLocks = installLocks(adapter);
    expect(await getAuthApi().signOut()).toMatchObject({ ...noDispatch, error: { code: 'AUTH_LOCK_UNAVAILABLE' } });
    expect(store()).toBe(before);
    expect(storedMarker()).toBeNull();
    expect(requests).toEqual([]);
  });

  it('lock wait timeout and generation changes while queued cannot dispatch', async () => {
    const before = fakeSession();
    const gate = Promise.withResolvers();
    const holder = locks.request(REFRESH_LOCK_NAME, () => gate.promise);
    try {
      const timeout = new AbortController();
      vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(timeout.signal);
      const waiting = getAuthApi().signOut();
      expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(1);
      timeout.abort(new DOMException('wait elapsed', 'TimeoutError'));
      expect(await waiting).toMatchObject({ ...noDispatch, error: { code: 'REQUEST_TIMEOUT' } });
      expect(store()).toBe(before);

      const queued = getAuthApi().signOut();
      store().setSession(sessionOf(STAFF, { accessToken: 'session-b' }));
      gate.resolve();
      expect(await queued).toMatchObject({ ...noDispatch, error: { code: 'REQUEST_ABORTED' } });
      expect(store().accessToken).toBe('session-b');
      expect(requests).toEqual([]);
    } finally {
      gate.resolve();
      await holder;
    }
  });

  it.each([
    ['valid', () => seed()],
    ['stale', () => seed(-8 * 24 * 60 * 60 * 1000)],
    ['malformed', () => localStorage.setItem(SIGN_OUT_MARKER_KEY, '{')],
    ['unavailable', () => vi.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => { throw new DOMException('denied', 'SecurityError'); })],
  ])('blocks pre-existing marker status %s before refresh', async (markerStatus, prepare) => {
    const before = fakeSession();
    prepare();
    const result = await getAuthApi().signOut();
    expect(result).toMatchObject({
      ...noDispatch, markerStatus, error: { code: markerStatus === 'unavailable' ? 'SIGN_OUT_MARKER_READ_FAILED' : 'SIGN_OUT_MARKER_BLOCKED' },
    });
    expect(store()).toBe(before);
    expect(requests).toEqual([]);
  });

  it('keeps the authenticated state when writing the marker fails', async () => {
    const before = fakeSession();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new DOMException('full', 'QuotaExceededError'); });
    expect(await getAuthApi().signOut()).toMatchObject({
      ...noDispatch, storageReason: 'QUOTA_EXCEEDED', error: { code: 'SIGN_OUT_MARKER_WRITE_FAILED' },
    });
    expect(store()).toBe(before);
    expect(storedMarker()).toBeNull();
    expect(requests.map(({ path }) => path)).toEqual(['/api/v1/auth/refresh', '/api/v1/me']);
  });

  it.each([
    [refreshPath, 'SESSION_EXPIRED'], [refreshPath, 'REFRESH_TOKEN_REUSED'], [refreshPath, 'SESSION_ENDED'], [mePath, 'SESSION_ENDED'],
  ])('%s answers %s: the server says that the session is over, so there is nothing left to confirm', async (path, code) => {
    fakeSession();
    server.use((path === refreshPath ? http.post : http.get)(path, () => errorResponse(code, 401)));
    expect(await getAuthApi().signOut()).toMatchObject({ logoutStarted: false, localCleared: true, serverConfirmed: 'alreadyEnded', error: { code } });
    expect(store()).toMatchObject({ status: 'anonymous', accessToken: null, sessionNotice: { reason: 'SESSION_ENDED' } });
    expect(storedMarker()).toBeNull();
  });

  it.each([
    ['refresh while offline', refreshPath, 'NETWORK_ERROR', () => HttpResponse.error()],
    ['refresh 503', refreshPath, 'SERVICE_UNAVAILABLE', () => errorResponse('SERVICE_UNAVAILABLE', 503)],
    ['refresh credential rejection', refreshPath, 'REFRESH_TOKEN_INVALID', () => errorResponse('REFRESH_TOKEN_INVALID', 401)],
    ['refresh 403 page of a firewall', refreshPath, 'NON_JSON_ERROR_RESPONSE', () => HttpResponse.html('<h1>403</h1>', { status: 403 })],
    ['verification while offline', mePath, 'NETWORK_ERROR', () => HttpResponse.error()],
    ['verification 503', mePath, 'SERVICE_UNAVAILABLE', () => errorResponse('SERVICE_UNAVAILABLE', 503)],
    ['verification 403 page of a firewall', mePath, 'NON_JSON_ERROR_RESPONSE', () => HttpResponse.html('<h1>403</h1>', { status: 403 })],
  ])('%s: leaves this browser as "not confirmed", keeps the marker and never dispatches logout', async (_label, path, code, response) => {
    fakeSession();
    const route = path === refreshPath ? http.post : http.get;
    server.use(route(path, response));
    expect(await getAuthApi().signOut()).toMatchObject({
      logoutStarted: false, localCleared: true, serverConfirmed: 'unknown', markerCleanup: { status: 'retained' }, error: { code }, warning: expect.any(String),
    });
    expect(store()).toMatchObject({ status: 'anonymous', accessToken: null, sessionNotice: { reason: 'SIGN_OUT_UNCONFIRMED' } });
    expect(storedMarker()).not.toBeNull(); // a reload does not bring the session back
    expect(requests.map((entry) => entry.path)).toEqual(path === refreshPath
      ? ['/api/v1/auth/refresh']
      : ['/api/v1/auth/refresh', '/api/v1/me']);
  });

  it.each([
    ['refresh', refreshPath, http.post],
    ['verification', mePath, http.get],
  ])('keeps the session when the %s fails and the marker can not be written (a reload would bring it back)', async (_label, path, route) => {
    const before = fakeSession();
    server.use(route(path, () => HttpResponse.error()));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new DOMException('full', 'QuotaExceededError'); });
    expect(await getAuthApi().signOut()).toMatchObject({ ...noDispatch, error: { code: 'NETWORK_ERROR' } });
    expect(store()).toBe(before);
    expect(storedMarker()).toBeNull();
  });

  it('checks generation again after verification and before writing the marker', async () => {
    fakeSession();
    server.use(http.get(mePath, () => {
      store().setSession(sessionOf(STAFF, { accessToken: 'new-user-token' }));
      return HttpResponse.json(CUSTOMER);
    }));
    expect(await getAuthApi().signOut()).toMatchObject({ ...noDispatch, error: { code: 'REQUEST_ABORTED' } });
    expect(storedMarker()).toBeNull();
    expect(store().accessToken).toBe('new-user-token');
    expect(requests).toHaveLength(2);
  });

  it('handles a transport preflight rejection without treating it as a dispatched logout', async () => {
    const before = fakeSession();
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(function (key, value) {
      original.call(this, key, value);
      vi.stubGlobal('fetch', undefined);
    });
    try {
      expect(await getAuthApi().signOut()).toMatchObject({
        ...noDispatch, error: { code: 'INVALID_REQUEST' }, markerCleanup: { status: 'removed' },
      });
      expect(store()).toBe(before);
      expect(storedMarker()).toBeNull();
      expect(requests).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('checks again after marker write and cleans up its own marker on pre-dispatch abort', async () => {
    const before = fakeSession();
    const controller = new AbortController();
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(function (key, value) {
      original.call(this, key, value);
      controller.abort();
    });
    expect(await getAuthApi().signOut({ signal: controller.signal })).toMatchObject({
      ...noDispatch, error: { code: 'REQUEST_ABORTED' }, markerCleanup: { status: 'removed' },
    });
    expect(store()).toBe(before);
    expect(storedMarker()).toBeNull();
    expect(requests).toHaveLength(2);
  });
});

describe('signOut after transport handoff', () => {
  it.each([
    ['a network rejection', () => HttpResponse.error(), 'NETWORK_ERROR'],
    ['an HTTP 500', () => errorResponse('INTERNAL_ERROR', 500), 'INTERNAL_ERROR'],
    ['an HTTP 503', () => errorResponse('SERVICE_UNAVAILABLE', 503), 'SERVICE_UNAVAILABLE'],
    ['an unexpected success status', () => HttpResponse.json({ ok: true }), 'INVALID_RESPONSE'],
    ['a non-confirming 401', () => errorResponse('TOKEN_INVALID', 401), 'TOKEN_INVALID'],
  ])('%s retains the marker, terminates locally and never retries', async (_label, response, code) => {
    fakeSession();
    server.use(http.post(logoutPath, response));
    expect(await getAuthApi().signOut()).toMatchObject({
      logoutStarted: true, localCleared: true, serverConfirmed: 'unknown', markerCleanup: { status: 'retained' }, error: { code }, warning: expect.any(String),
    });
    expect(store()).toMatchObject({ status: 'anonymous', accessToken: null, sessionNotice: { reason: 'SIGN_OUT_UNCONFIRMED' } });
    expect(storedMarker()).not.toBeNull();
    assertOneLogout();
  });

  it('distinguishes an already-ended Bearer session and keeps the marker because the controller did not run', async () => {
    fakeSession();
    server.use(http.post(logoutPath, () => errorResponse('SESSION_ENDED', 401)));
    expect(await getAuthApi().signOut()).toMatchObject({
      logoutStarted: true, localCleared: true, serverConfirmed: 'alreadyEnded', markerCleanup: { status: 'retained' },
    });
    expect(store().sessionNotice).toMatchObject({ kind: 'signedOut', reason: 'SESSION_ENDED' });
    expect(storedMarker()).not.toBeNull();
    assertOneLogout();
  });

  it('reports marker cleanup failure after 204 without undoing local termination', async () => {
    fakeSession();
    server.use(http.post(logoutPath, () => new HttpResponse(null, { status: 204 })));
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementationOnce(() => { throw new DOMException('denied', 'SecurityError'); });
    expect(await getAuthApi().signOut()).toMatchObject({
      logoutStarted: true, localCleared: true, serverConfirmed: true, markerCleanup: { status: 'unavailable', reason: 'SECURITY_ERROR' },
    });
    expect(store().status).toBe('anonymous');
    expect(storedMarker()).not.toBeNull();
    assertOneLogout();
  });

  it('uses L3 for timeout after dispatch', async () => {
    fakeSession();
    const started = Promise.withResolvers();
    const reply = Promise.withResolvers();
    const controller = new AbortController();
    server.use(http.post(logoutPath, async () => {
      started.resolve();
      await reply.promise;
      return new HttpResponse(null, { status: 204 });
    }));
    const waiting = getAuthApi().signOut({ signal: controller.signal });
    try {
      await started.promise;
      controller.abort(new DOMException('deadline elapsed', 'TimeoutError'));
      expect(await waiting).toMatchObject({
        logoutStarted: true, localCleared: true, serverConfirmed: 'unknown',
        markerCleanup: { status: 'retained' }, error: { code: 'REQUEST_TIMEOUT', outcomeUncertain: true },
      });
      expect(storedMarker()).not.toBeNull();
      assertOneLogout();
    } finally {
      reply.resolve();
    }
  });

  it.each([
    ['delayed 204', () => new HttpResponse(null, { status: 204 }), true, { status: 'removed' }],
    ['delayed 503', () => errorResponse('SERVICE_UNAVAILABLE', 503), 'unknown', { status: 'retained' }],
  ])('%s preserves a newer generation and coalesces the duplicate intent', async (_label, response, serverConfirmed, markerCleanup) => {
    fakeSession();
    const started = Promise.withResolvers();
    const reply = Promise.withResolvers();
    server.use(http.post(logoutPath, async () => {
      started.resolve();
      await reply.promise;
      return response();
    }));
    const action = getAuthApi().signOut;
    const first = action();
    expect(action()).toBe(first);
    try {
      await started.promise;
      store().setSession(sessionOf(STAFF, { accessToken: 'new-session' }));
      reply.resolve();
      expect(await first).toMatchObject({ logoutStarted: true, localCleared: false, serverConfirmed, markerCleanup });
      expect(store()).toMatchObject({ status: 'authenticated', accessToken: 'new-session', sessionNotice: null });
      if (serverConfirmed === true) expect(storedMarker()).toBeNull();
      else expect(storedMarker()).not.toBeNull();
      assertOneLogout();
      expect(requests.filter(({ path }) => path === '/api/v1/auth/refresh')).toHaveLength(1);
    } finally {
      reply.resolve();
    }
  });

  it('uses a fresh rotation even with an existing R4 candidate', async () => {
    fakeSession();
    server.use(
      http.get(mePath, () => errorResponse('SERVICE_UNAVAILABLE', 503), { once: true }),
      http.post(logoutPath, () => new HttpResponse(null, { status: 204 })),
    );
    await expect(getRefreshCoordinator().refreshSession()).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    server.use(http.post(refreshPath, () => HttpResponse.json({ ...newTokens, accessToken: 'fresh-for-logout-only' }), { once: true }));
    expect(await getAuthApi().signOut()).toMatchObject({ serverConfirmed: true });
    expect(requests.filter(({ path }) => path === '/api/v1/auth/refresh')).toHaveLength(2);
    expect(requests.at(-2).auth).toBe('Bearer fresh-for-logout-only');
    expect(requests.at(-1).auth).toBe('Bearer fresh-for-logout-only');
    assertOneLogout();
  });
});

describe('login and verify marker cleanup', () => {
  it('clears the marker after a 200 login', async () => {
    seed();
    await expect(getAuthApi().login(credentials)).resolves.toMatchObject({ kind: 'signedIn' });
    expect(storedMarker()).toBeNull();
  });

  it('retains the marker for a login challenge and clears it after successful verify under the lock', async () => {
    seed();
    const api = getAuthApi();
    const challenge = await api.login({ ...credentials, username: 'sinta_ops' });
    expect(challenge.kind).toBe('verificationRequired');
    expect(storedMarker()).not.toBeNull();
    const remove = Storage.prototype.removeItem;
    const spy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementationOnce(function (key) {
      expect(locks.holder(REFRESH_LOCK_NAME)).not.toBeNull();
      return remove.call(this, key);
    });
    expect(await api.verifyCode({ challengeId: challenge.challenge.challengeId, code: '424242' })).toMatchObject({ user: { username: 'sinta_ops' } });
    expect(spy).toHaveBeenCalledWith(SIGN_OUT_MARKER_KEY);
    expect(storedMarker()).toBeNull();
  });

  it('returns the new session together with an honest cleanup failure', async () => {
    seed();
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementationOnce(() => { throw new DOMException('denied', 'SecurityError'); });
    expect(await getAuthApi().login(credentials)).toMatchObject({
      kind: 'signedIn', session: { user: { username: 'raka_demo' } },
      markerCleanup: { status: 'unavailable', reason: 'SECURITY_ERROR' },
    });
    expect(storedMarker()).not.toBeNull();
  });
});
