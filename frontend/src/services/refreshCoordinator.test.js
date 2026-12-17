// @vitest-environment jsdom
import { http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../mocks/auth/index.js';
import { MOCK_ONLY_SIGN_IN_PHRASE } from '../mocks/auth/credentials.js';
import { server } from '../mocks/server.js';
import { setScenario } from '../mocks/scenarios.js';
import { CUSTOMER, STAFF, sessionOf } from '../test/authFixtures.js';
import { setupMockServer } from '../test/mockServer.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { AppError, ERROR_CODES, isAbortError } from './appError.js';
import { createAuthApi } from './authApi.js';
import { acceptRefreshedSession, getRefreshCoordinator } from './authRefreshSetup.js';
import { createAuthTransport } from './authTransport.js';
import { readAuthSnapshot } from './authTransportSetup.js';
import { createHttpClient } from './httpClient.js';
import { createRefreshCoordinator } from './refreshCoordinator.js';

const store = () => useAuthStore.getState();
const settle = (promise) => promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
const deferred = () => {
  const d = {};
  d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
  return d;
};
const answerOf = (token, userId = CUSTOMER.userId) => ({
  accessToken: token,
  accessTokenExpiresAt: '2026-12-14T08:30:00Z',
  sessionExpiresAt: '2026-12-21T08:00:00Z',
  user: { userId },
});
const signIn = (user = CUSTOMER, token = 'token-one') => store().setSession(sessionOf(user, { accessToken: token }));

/** A coordinator on a hand-made refresh: every call to it is counted and answered when the test says so. */
function fakeSetup() {
  const calls = [];
  const refresh = vi.fn(() => {
    const d = deferred();
    calls.push(d);
    return d.promise;
  });
  const coordinator = createRefreshCoordinator({ refresh, getAuth: readAuthSnapshot, accept: acceptRefreshedSession, runExclusive: (task) => task() });
  return { coordinator, refresh, calls };
}

beforeEach(() => resetAuthStoreForTests());

describe('one caller', () => {
  it('sends one refresh and writes the new token to the store', async () => {
    const { coordinator, refresh, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-one');
    const before = store();
    const pending = coordinator.refreshSession();
    expect(refresh).toHaveBeenCalledExactlyOnceWith({ generation: before.generation });
    calls[0].resolve(answerOf('token-two'));
    const result = await pending;
    expect(result).toEqual({ status: 'refreshed', generation: before.generation });
    expect(store().accessToken).toBe('token-two');
    expect(store().accessTokenExpiresAt).toBe('2026-12-14T08:30:00Z');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('keeps the generation, the status, the user and the session end (a refresh is not a new session)', async () => {
    const { coordinator, calls } = fakeSetup();
    signIn(STAFF, 'token-one');
    const before = store();
    const pending = coordinator.refreshSession();
    calls[0].resolve(answerOf('token-two', STAFF.userId));
    await pending;
    const after = store();
    expect(after.generation).toBe(before.generation);
    expect(after.status).toBe('authenticated');
    expect(after.user).toBe(before.user);
    expect(after.user.staffRoles).toEqual(STAFF.staffRoles);
    expect(after.sessionExpiresAt).toBe(before.sessionExpiresAt);
    expect(after.challenge).toBeNull();
  });

  it('hands out no token: the result says only "refreshed"', async () => {
    const { coordinator, calls } = fakeSetup();
    signIn();
    const pending = coordinator.refreshSession();
    calls[0].resolve(answerOf('secret-new-token'));
    const result = await pending;
    expect(JSON.stringify(result)).not.toContain('secret-new-token');
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('can run again after it finished (the next refresh is a new one)', async () => {
    const { coordinator, refresh, calls } = fakeSetup();
    signIn();
    const first = coordinator.refreshSession();
    calls[0].resolve(answerOf('token-two'));
    await first;
    expect(coordinator.isRefreshing()).toBe(false);
    const second = coordinator.refreshSession();
    expect(refresh).toHaveBeenCalledTimes(2);
    calls[1].resolve(answerOf('token-three'));
    const result = await second;
    expect(result.status).toBe('refreshed');
    expect(store().accessToken).toBe('token-three');
  });
});

describe('concurrent callers share one refresh', () => {
  it.each([2, 5, 10])('%i callers: ONE refresh is sent, all get the same Promise result, the token is written once', async (count) => {
    const { coordinator, refresh, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-one');
    const writes = [];
    const unsubscribe = useAuthStore.subscribe((state, previous) => {
      if (state.accessToken !== previous.accessToken) writes.push(state.accessToken);
    });

    const promises = Array.from({ length: count }, () => coordinator.refreshSession());
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(coordinator.isRefreshing()).toBe(true);

    calls[0].resolve(answerOf('token-two'));
    const results = await Promise.all(promises);
    unsubscribe();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(1);
    for (const result of results) expect(result).toBe(results[0]); // the very same frozen object
    expect(writes).toEqual(['token-two']);
    expect(store().accessToken).toBe('token-two');
    expect(coordinator.isRefreshing()).toBe(false);
  });

  it('callers that arrive while the refresh is on the wire join it; one that arrives after it finished starts a new one', async () => {
    const { coordinator, refresh, calls } = fakeSetup();
    signIn();
    const early = coordinator.refreshSession();
    await Promise.resolve();
    const late = coordinator.refreshSession(); // still pending: joins
    expect(refresh).toHaveBeenCalledTimes(1);
    calls[0].resolve(answerOf('token-two'));
    await Promise.all([early, late]);
    const next = coordinator.refreshSession();
    expect(refresh).toHaveBeenCalledTimes(2);
    calls[1].resolve(answerOf('token-three'));
    await next;
  });

  it('one caller aborting does not cancel the refresh for the others', async () => {
    const { coordinator, refresh, calls } = fakeSetup();
    signIn();
    const controller = new AbortController();
    const impatient = settle(coordinator.refreshSession({ signal: controller.signal }));
    const patient = coordinator.refreshSession();
    controller.abort();
    const gone = await impatient;
    expect(gone.ok).toBe(false);
    expect(isAbortError(gone.error)).toBe(true);
    expect(gone.error.code).toBe(ERROR_CODES.REQUEST_ABORTED);
    expect(refresh).toHaveBeenCalledTimes(1);
    calls[0].resolve(answerOf('token-two'));
    expect((await patient).status).toBe('refreshed');
    expect(store().accessToken).toBe('token-two');
  });

  it('an already aborted caller sends nothing', async () => {
    const { coordinator, refresh } = fakeSetup();
    signIn();
    const controller = new AbortController();
    controller.abort();
    const outcome = await settle(coordinator.refreshSession({ signal: controller.signal }));
    expect(outcome.error.code).toBe('REQUEST_ABORTED');
    expect(refresh).not.toHaveBeenCalled();
    expect(coordinator.isRefreshing()).toBe(false);
  });

  it('when every caller aborted and the refresh then fails, nothing is left unhandled and the next call can start', async () => {
    const { coordinator, refresh, calls } = fakeSetup();
    signIn();
    const unhandled = vi.fn();
    globalThis.process.on('unhandledRejection', unhandled);
    try {
      const controller = new AbortController();
      const waiting = settle(coordinator.refreshSession({ signal: controller.signal }));
      controller.abort();
      await waiting;
      calls[0].reject(new AppError('no', { code: 'REFRESH_TOKEN_INVALID', status: 401 }));
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
      expect(coordinator.isRefreshing()).toBe(false);
      void coordinator.refreshSession();
      expect(refresh).toHaveBeenCalledTimes(2);
    } finally {
      globalThis.process.off('unhandledRejection', unhandled);
    }
  });
});

describe('refresh failure', () => {
  const failures = [
    ['REFRESH_TOKEN_INVALID', () => new AppError('x', { code: 'REFRESH_TOKEN_INVALID', status: 401, requestId: 'r1' })],
    ['REFRESH_TOKEN_REUSED', () => new AppError('x', { code: 'REFRESH_TOKEN_REUSED', status: 401, requestId: 'r2' })],
    ['SESSION_EXPIRED', () => new AppError('x', { code: 'SESSION_EXPIRED', status: 401, requestId: 'r3' })],
    ['HTTP 500', () => new AppError('x', { code: 'INTERNAL_ERROR', status: 500, requestId: 'r4' })],
    ['a network failure', () => new AppError('x', { code: ERROR_CODES.NETWORK_ERROR })],
    ['an aborted request', () => new AppError('x', { code: ERROR_CODES.REQUEST_ABORTED })],
  ];

  it.each(failures)('%s: every waiter gets the same error, nothing changes, nothing is retried, the next call starts fresh', async (_label, makeError) => {
    const { coordinator, refresh, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-one');
    const before = { ...store() };
    const waiters = Array.from({ length: 5 }, () => settle(coordinator.refreshSession()));
    const error = makeError();
    calls[0].reject(error);
    const outcomes = await Promise.all(waiters);

    for (const outcome of outcomes) {
      expect(outcome.ok).toBe(false);
      expect(outcome.error).toBe(error); // the same object: type, code, status and request id are untouched
    }
    expect(refresh).toHaveBeenCalledTimes(1); // no second refresh
    expect(coordinator.isRefreshing()).toBe(false); // the rejected Promise was forgotten
    for (const key of ['status', 'accessToken', 'generation', 'user', 'sessionExpiresAt', 'accessTokenExpiresAt']) expect(store()[key], key).toBe(before[key]);

    const again = coordinator.refreshSession(); // a later call is a new refresh, not the old rejection
    expect(refresh).toHaveBeenCalledTimes(2);
    calls[1].resolve(answerOf('token-two'));
    expect((await again).status).toBe('refreshed');
  });

  it('a failure is never turned into another code (a refresh error is not "TOKEN_EXPIRED")', async () => {
    const { coordinator, calls } = fakeSetup();
    signIn();
    const waiting = settle(coordinator.refreshSession());
    calls[0].reject(new AppError('x', { code: 'REFRESH_TOKEN_REUSED', status: 401 }));
    expect((await waiting).error.code).toBe('REFRESH_TOKEN_REUSED');
  });

  it('something that is not an AppError is made into one', async () => {
    const { coordinator, calls } = fakeSetup();
    signIn();
    const waiting = settle(coordinator.refreshSession());
    calls[0].reject(new TypeError('Failed to fetch'));
    const { error } = await waiting;
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe(ERROR_CODES.NETWORK_ERROR);
  });

  it('an answer that the store refuses is not kept, and every waiter is told', async () => {
    const { coordinator, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-one');
    const waiters = [settle(coordinator.refreshSession()), settle(coordinator.refreshSession())];
    calls[0].resolve({ ...answerOf('token-two'), accessTokenExpiresAt: 'not a time' });
    const outcomes = await Promise.all(waiters);
    expect(outcomes.map((o) => o.error?.code)).toEqual(['REQUEST_ABORTED', 'REQUEST_ABORTED']);
    expect(store().accessToken).toBe('token-one');
  });

  it('an answer for ANOTHER user is never taken', async () => {
    const { coordinator, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-one');
    const waiting = settle(coordinator.refreshSession());
    calls[0].resolve(answerOf('token-of-someone-else', STAFF.userId));
    expect((await waiting).error.code).toBe('REQUEST_ABORTED');
    expect(store().accessToken).toBe('token-one');
  });
});

describe('generation race', () => {
  it('a refresh of an old generation that succeeds late is thrown away: the new session is untouched', async () => {
    const { coordinator, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-of-A');
    const started = store().generation;
    const waiting = settle(coordinator.refreshSession());

    store().clearSession(); // the user logs out: another generation
    expect(store().generation).toBeGreaterThan(started);
    const afterLogout = { ...store() };
    calls[0].resolve(answerOf('late-token-of-A'));
    const outcome = await waiting;

    expect(outcome.ok).toBe(false);
    expect(outcome.error.code).toBe('REQUEST_ABORTED');
    expect(outcome.error.outcomeUncertain).toBe(false);
    expect(store().status).toBe('anonymous');
    expect(store().accessToken).toBeNull();
    expect(store().generation).toBe(afterLogout.generation);
  });

  it('user A logs out, user B logs in, A\'s refresh finishes late: A\'s token never reaches B', async () => {
    const { coordinator, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-of-A');
    const waitingA = settle(coordinator.refreshSession());
    store().clearSession();
    signIn(STAFF, 'token-of-B');
    const stateOfB = { ...store() };

    calls[0].resolve(answerOf('late-token-of-A', CUSTOMER.userId));
    expect((await waitingA).error.code).toBe('REQUEST_ABORTED');
    expect(store().accessToken).toBe('token-of-B');
    expect(store().user.username).toBe('sinta_ops');
    expect(store().generation).toBe(stateOfB.generation);
    expect(store().status).toBe('authenticated');
  });

  it('...even when the late answer claims to be user B', async () => {
    const { coordinator, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-of-A');
    const waiting = settle(coordinator.refreshSession());
    store().clearSession();
    signIn(CUSTOMER, 'token-of-B'); // the same person signs in again: a NEW generation
    calls[0].resolve(answerOf('late-token-of-A', CUSTOMER.userId));
    expect((await waiting).error.code).toBe('REQUEST_ABORTED');
    expect(store().accessToken).toBe('token-of-B');
  });

  it('a late FAILURE of the old session does not clear or change the new session', async () => {
    const { coordinator, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-of-A');
    const waiting = settle(coordinator.refreshSession());
    store().clearSession();
    signIn(STAFF, 'token-of-B');
    calls[0].reject(new AppError('x', { code: 'REFRESH_TOKEN_REUSED', status: 401 }));
    expect((await waiting).error.code).toBe('REFRESH_TOKEN_REUSED');
    expect(store()).toMatchObject({ status: 'authenticated', accessToken: 'token-of-B' });
  });

  it('a refresh never starts when nobody is signed in (it would spend the one-time cookie for nothing)', async () => {
    const { coordinator, refresh } = fakeSetup();
    for (const arrange of [() => {}, () => store().markAnonymous(), () => store().markUnavailable()]) {
      arrange();
      const outcome = await settle(coordinator.refreshSession());
      expect(outcome.error.code).toBe('REQUEST_ABORTED');
    }
    expect(refresh).not.toHaveBeenCalled();
  });

  it('a call of a NEW generation does not join the old refresh and does not run beside it: it waits, then sends its own', async () => {
    const { coordinator, refresh, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-of-A');
    const waitingA = settle(coordinator.refreshSession());
    store().clearSession();
    signIn(STAFF, 'token-of-B');
    const waitingB = coordinator.refreshSession();
    expect(refresh).toHaveBeenCalledTimes(1); // B waits: never two refresh requests at once

    calls[0].resolve(answerOf('late-token-of-A'));
    expect((await waitingA).ok).toBe(false);
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    calls[1].resolve(answerOf('fresh-token-of-B', STAFF.userId));
    expect((await waitingB).status).toBe('refreshed');
    expect(store().accessToken).toBe('fresh-token-of-B');
    expect(store().user.username).toBe('sinta_ops');
  });

  it('a queued refresh whose session ended while it waited is never sent', async () => {
    const { coordinator, refresh, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-of-A');
    const waitingA = settle(coordinator.refreshSession());
    store().clearSession();
    signIn(STAFF, 'token-of-B');
    const waitingB = settle(coordinator.refreshSession());
    store().clearSession(); // B signs out before it gets its turn
    calls[0].resolve(answerOf('late-token-of-A'));
    await waitingA;
    expect((await waitingB).error.code).toBe('REQUEST_ABORTED');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('callers of the queued generation share the queued refresh too', async () => {
    const { coordinator, refresh, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-of-A');
    void settle(coordinator.refreshSession());
    store().clearSession();
    signIn(STAFF, 'token-of-B');
    const group = [coordinator.refreshSession(), coordinator.refreshSession(), coordinator.refreshSession()];
    calls[0].resolve(answerOf('late-token-of-A'));
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    calls[1].resolve(answerOf('token-two-of-B', STAFF.userId));
    const results = await Promise.all(group);
    expect(results[1]).toBe(results[0]);
    expect(results[2]).toBe(results[0]);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});

describe('the module itself', () => {
  it('needs refresh, getAuth and accept', () => {
    for (const bad of [undefined, {}, { refresh() {}, getAuth() {} }, { refresh: 'no', getAuth() {}, accept() {} }]) expect(() => createRefreshCoordinator(bad)).toThrow(TypeError);
  });

  it('is frozen and has only refreshSession and isRefreshing', () => {
    const { coordinator } = fakeSetup();
    expect(Object.isFrozen(coordinator)).toBe(true);
    expect(Object.keys(coordinator).sort()).toEqual(['isRefreshing', 'refreshSession']);
  });

  it('holds nothing on window, in storage or in the console', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
    const before = Object.keys(window);
    const { coordinator, calls } = fakeSetup();
    signIn(CUSTOMER, 'token-one');
    const pending = coordinator.refreshSession();
    calls[0].resolve(answerOf('secret-new-token'));
    await pending;
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(document.cookie).toBe('');
    expect(Object.keys(window)).toEqual(before);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// The real thing: the HTTP client, the transport, authApi.refresh(), the mock API (MSW, handlers of Batch 8b-3) and the real store.
describe('with the mock API, the real HTTP client, the transport and the real store', () => {
  setupMockServer();
  const client = createHttpClient({ baseUrl: '/api/v1' });
  const transport = createAuthTransport({ client, getAuth: readAuthSnapshot });
  const api = createAuthApi(transport);
  const coordinator = createRefreshCoordinator({
    refresh: () => api.refresh(), getAuth: readAuthSnapshot, accept: acceptRefreshedSession, runExclusive: (task) => task(),
  });
  beforeEach(() => mockAuth.resetAuthMock({ now: '2026-12-14T08:00:00Z' }));

  /** The requests that really reach the mock API, in order: path, whether a Bearer token was sent. */
  function watchRequests() {
    const seen = [];
    const listener = ({ request }) => seen.push({ path: new URL(request.url).pathname, bearer: request.headers.get('authorization') !== null });
    server.events.on('request:start', listener);
    return { seen, stop: () => server.events.removeListener('request:start', listener) };
  }
  const refreshCount = (seen) => seen.filter((entry) => entry.path === '/api/v1/auth/refresh').length;

  async function signInThroughApi(username = 'raka_demo') {
    const result = await api.login({ username, password: MOCK_ONLY_SIGN_IN_PHRASE });
    store().setSession(result.session);
    return result.session;
  }

  it.each([1, 2, 5, 10])('%i callers rotate once and refuse the unverified answer', async (count) => {
    const first = await signInThroughApi();
    const generation = store().generation;
    const watcher = watchRequests();
    try {
      const results = await Promise.all(Array.from({ length: count }, () => settle(coordinator.refreshSession())));
      expect(watcher.seen).toEqual([{ path: '/api/v1/auth/refresh', bearer: false }]);
      expect(results[0].error.code).toBe('REQUEST_ABORTED');
      for (const result of results) expect(result.error).toBe(results[0].error);
      expect(store()).toMatchObject({ accessToken: first.accessToken, generation });
      expect(mockAuth.getSession(1).status).toBe('ACTIVE');
    } finally {
      watcher.stop();
    }
  });

  it('the problem it solves: two refreshes WITHOUT the coordinator end the session (one-time refresh token)', async () => {
    await signInThroughApi();
    // hold both requests until both are on the wire, then let them go together (no timing luck involved)
    let arrived = 0;
    const open = deferred();
    server.use(
      http.post('*/api/v1/auth/refresh', async () => {
        arrived += 1;
        if (arrived >= 2) open.resolve();
        await open.promise;
        return undefined;
      }),
    );
    const [a, b] = await Promise.all([settle(api.refresh()), settle(api.refresh())]);
    expect([a, b].filter((o) => !o.ok).map((o) => o.error.code)).toEqual(['REFRESH_TOKEN_REUSED']);
    expect(mockAuth.getSession(1).status).toBe('REVOKED');
  });

  it('successive refreshes each rotate the cookie and keep working', async () => {
    await signInThroughApi();
    const tokens = [store().accessToken];
    for (let i = 0; i < 3; i += 1) {
      tokens.push((await api.refresh()).accessToken);
    }
    expect(new Set(tokens).size).toBe(4);
    expect((await api.me()).username).toBe('raka_demo');
  });

  it('an expired access token stays expired until identity can be verified', async () => {
    await signInThroughApi();
    mockAuth.authClock.advance(900_000);
    const watcher = watchRequests();
    try {
      const failure = await settle(api.me());
      expect(failure.error).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
      expect(watcher.seen).toHaveLength(1); // the transport did not refresh or retry by itself
      await expect(coordinator.refreshSession()).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      expect((await settle(api.me())).error.code).toBe('TOKEN_EXPIRED');
      expect(watcher.seen.map((entry) => entry.path)).toEqual(['/api/v1/me', '/api/v1/auth/refresh', '/api/v1/me']);
    } finally {
      watcher.stop();
    }
  });

  it('REFRESH_TOKEN_REUSED from the mock reaches every caller as the same error', async () => {
    const code = 'REFRESH_TOKEN_REUSED';
    const session = await signInThroughApi();
    const oldCookie = mockAuth.readRefreshCookie();
    await api.refresh();
    mockAuth.setRefreshCookie(oldCookie); // an old refresh token is presented again
    const before = { ...store() };
    const watcher = watchRequests();
    try {
      const outcomes = await Promise.all(Array.from({ length: 5 }, () => settle(coordinator.refreshSession())));
      expect(refreshCount(watcher.seen)).toBe(1);
      for (const outcome of outcomes) expect(outcome.error).toBe(outcomes[0].error);
      expect(outcomes[0].error).toMatchObject({ status: 401, code });
      expect(store().accessToken).toBe(before.accessToken); // the store is not touched: ending the session is a later policy
      expect(store().status).toBe('authenticated');
      expect(coordinator.isRefreshing()).toBe(false);
      expect(session.accessToken).toBe(store().accessToken);
    } finally {
      watcher.stop();
    }
  });

  it('REFRESH_TOKEN_INVALID (no cookie) and SESSION_EXPIRED (past the end of the session) come through unchanged', async () => {
    await signInThroughApi();
    mockAuth.clearRefreshCookie();
    expect((await settle(coordinator.refreshSession())).error).toMatchObject({ status: 401, code: 'REFRESH_TOKEN_INVALID' });

    mockAuth.resetAuthMock({ now: '2026-12-14T08:00:00Z' });
    resetAuthStoreForTests();
    await signInThroughApi();
    mockAuth.authClock.advance(7 * 24 * 3600 * 1000);
    expect((await settle(coordinator.refreshSession())).error).toMatchObject({ status: 401, code: 'SESSION_EXPIRED' });
    expect(store().status).toBe('authenticated'); // the coordinator does not end the session
  });

  it('HTTP 500 and 503 (scenarios), and a network failure, come through; the next call can try again', async () => {
    await signInThroughApi();
    setScenario({ name: 'refreshServiceError', status: 500, domains: ['auth'] });
    expect((await settle(coordinator.refreshSession())).error).toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });
    setScenario({ name: 'refreshServiceError', status: 503, domains: ['auth'] });
    expect((await settle(coordinator.refreshSession())).error).toMatchObject({ status: 503, code: 'DATABASE_BUSY' });
    setScenario('success');
    server.use(http.post('*/api/v1/auth/refresh', () => Response.error()));
    expect((await settle(coordinator.refreshSession())).error.code).toBe(ERROR_CODES.NETWORK_ERROR);
    server.resetHandlers();
    expect(mockAuth.readRefreshCookie()).toBeNull();
    expect((await settle(coordinator.refreshSession())).error.code).toBe('REFRESH_TOKEN_INVALID');
    expect(coordinator.isRefreshing()).toBe(false);
  });

  it('logout while the refresh is on the wire: the late answer does not bring the session back', async () => {
    await signInThroughApi();
    setScenario({ name: 'slow', delayMs: 50, domains: ['auth'] });
    const waiting = settle(coordinator.refreshSession());
    store().clearSession(); // the user signs out
    const outcome = await waiting;
    expect(outcome.error.code).toBe('REQUEST_ABORTED');
    expect(store()).toMatchObject({ status: 'anonymous', accessToken: null, user: null });
  });

  it('user A logs out and user B logs in while A\'s refresh runs: B keeps B\'s token and B\'s profile', async () => {
    await signInThroughApi('raka_demo');
    setScenario({ name: 'slow', delayMs: 50, domains: ['auth'] });
    const waitingA = settle(coordinator.refreshSession());
    store().clearSession();
    setScenario('success');
    // B signs in straight away (the mock answers right away; A's refresh is still waiting in its scenario delay)
    const challenge = await api.login({ username: 'sinta_ops', password: MOCK_ONLY_SIGN_IN_PHRASE });
    store().setSession(await api.verifyCode({ challengeId: challenge.challenge.challengeId, code: '424242' }));
    const tokenOfB = store().accessToken;
    const outcome = await waitingA;
    expect(outcome.ok).toBe(false);
    expect(store().accessToken).toBe(tokenOfB);
    expect(store().user.username).toBe('sinta_ops');
    expect((await api.me()).username).toBe('sinta_ops');
  });

  it('requires the lock runner because refresh has no unlocked fallback', () => {
    expect(() => createRefreshCoordinator({ refresh() {}, getAuth() {}, accept() {} })).toThrow(/runExclusive/);
  });

  it('the coordinator of the app (authRefreshSetup) is built on first use, once', () => {
    vi.stubEnv('VITE_API_MODE', 'mock');
    try {
      const first = getRefreshCoordinator();
      expect(Object.keys(first).sort()).toEqual(['isRefreshing', 'refreshSession']);
      expect(getRefreshCoordinator()).toBe(first);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('no browser storage, no cookie access from JavaScript and no console output', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
    await signInThroughApi();
    await expect(Promise.all([coordinator.refreshSession(), coordinator.refreshSession()])).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(document.cookie).toBe('');
  });
});
