// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../mocks/auth/index.js';
import { MOCK_ONLY_SIGN_IN_PHRASE } from '../mocks/auth/credentials.js';
import { setScenario } from '../mocks/scenarios.js';
import { server } from '../mocks/server.js';
import { CUSTOMER, STAFF, sessionOf } from '../test/authFixtures.js';
import { createFakeLockManager, installLocks } from '../test/fakeLocks.js';
import { setupMockServer } from '../test/mockServer.js';
import { REFRESH_LOCK_NAME } from './refreshLock.js';

/**
 * Several TABS of the app, in one test process. A tab is an independent set of module instances (its own auth store, its own
 * single-flight coordinator, its own lock object), made with vi.resetModules() and a fresh import: nothing is shared between
 * tabs except what a real browser shares: the cookie (here the in-memory jar of the mock API), the server (MSW) and
 * navigator.locks (here the fake manager of src/test/fakeLocks.js, which is checked against Node's real one in refreshLock.test.js).
 */
setupMockServer();
const settle = (promise) => promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
const deferred = () => {
  const d = {};
  d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
  return d;
};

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

async function openTab(name) {
  vi.resetModules();
  const [{ useAuthStore }, setup, { describeAuthError }, { getAuthApi }] = await Promise.all([
    import('../stores/useAuthStore.js'), import('./authRefreshSetup.js'), import('./authErrors.js'), import('./authServices.js'),
  ]);
  // describeAuthError comes from the TAB's own modules: an AppError of one tab is not an instance of another tab's AppError class
  return { name, api: getAuthApi(), store: useAuthStore, coordinator: setup.getRefreshCoordinator(), state: () => useAuthStore.getState(), describe: describeAuthError };
}

/** One person signs in once (one cookie, one session); every tab then holds a session of that person in its OWN memory. */
async function signInEverywhere(tabs, { username = 'raka_demo', user = CUSTOMER } = {}) {
  const response = await fetch('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: MOCK_ONLY_SIGN_IN_PHRASE, clientType: 'WEB' }),
  });
  const { accessToken } = await response.json();
  for (const tab of tabs) tab.state().setSession(sessionOf(user, { accessToken })); // the token that expired in every tab
  return accessToken;
}

/** What really reaches the server's refresh endpoint: how many, how many at the same time, and with which cookie. */
function watchRefresh() {
  const requests = [];
  let inFlight = 0;
  let mostAtOnce = 0;
  const isRefresh = (request) => new URL(request.url).pathname === '/api/v1/auth/refresh';
  const onStart = ({ request }) => {
    if (!isRefresh(request)) return;
    inFlight += 1;
    mostAtOnce = Math.max(mostAtOnce, inFlight);
    requests.push({ cookie: mockAuth.readRefreshCookie() });
  };
  const onEnd = ({ request }) => {
    if (isRefresh(request)) inFlight -= 1;
  };
  server.events.on('request:start', onStart);
  server.events.on('request:end', onEnd);
  return {
    requests,
    get mostAtOnce() {
      return mostAtOnce;
    },
    stop: () => {
      server.events.removeListener('request:start', onStart);
      server.events.removeListener('request:end', onEnd);
    },
  };
}

/** Holds every refresh request until `count` of them have arrived, then lets them all go on together (no timing luck involved). */
function gateRefreshRequests(count) {
  let arrived = 0;
  const open = deferred();
  server.use(
    http.post('*/api/v1/auth/refresh', async () => {
      arrived += 1;
      if (arrived >= count) open.resolve();
      await open.promise;
      return undefined; // on to the real handler of the mock API
    }),
  );
}

const slowRefresh = (delayMs = 40) => setScenario({ name: 'slow', delayMs, domains: ['auth'] });
/** Another "tab" that holds the refresh lock until the test lets go. */
function holdLock() {
  const release = deferred();
  void locks.request(REFRESH_LOCK_NAME, () => release.promise);
  return release.resolve;
}
const holders = () => {
  let held = 0;
  let most = 0;
  for (const event of locks.events) {
    if (event.type === 'granted') held += 1;
    if (event.type === 'released') held -= 1;
    most = Math.max(most, held);
  }
  return most;
};

describe('two tabs', () => {
  it('refresh at the same moment: they take turns, the second uses the cookie the first rotated, nobody is REUSED', async () => {
    const [a, b] = [await openTab('A'), await openTab('B')];
    const original = await signInEverywhere([a, b]);
    slowRefresh();
    const watcher = watchRefresh();
    const order = [];
    a.store.subscribe((s, p) => s.accessToken !== p.accessToken && order.push(['A', s.accessToken]));
    b.store.subscribe((s, p) => s.accessToken !== p.accessToken && order.push(['B', s.accessToken]));
    try {
      const [fromA, fromB] = await Promise.all([settle(a.coordinator.refreshSession()), settle(b.coordinator.refreshSession())]);

      expect([fromA.ok, fromB.ok]).toEqual([true, true]);
      expect(watcher.requests).toHaveLength(2); // one refresh per tab, not zero and not more
      expect(watcher.mostAtOnce).toBe(1); // never together
      expect(watcher.requests[1].cookie).not.toBe(watcher.requests[0].cookie); // the second one used the rotated cookie
      expect(mockAuth.getSession(1).status).toBe('ACTIVE'); // no REFRESH_TOKEN_REUSED, the session was not revoked
      expect(holders()).toBe(1); // the lock was never held by two at once
      expect(locks.events.filter((e) => e.type === 'granted')).toHaveLength(2);
      expect(locks.events.filter((e) => e.type === 'released')).toHaveLength(2);
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();

      expect(order).toEqual([['A', a.state().accessToken], ['B', b.state().accessToken]]);
      expect(new Set([original, a.state().accessToken, b.state().accessToken]).size).toBe(3);
    } finally {
      watcher.stop();
    }
  });

  it('while the second tab waits, it has sent nothing; it sends only after the first one is done', async () => {
    const [a, b] = [await openTab('A'), await openTab('B')];
    await signInEverywhere([a, b]);
    slowRefresh(60);
    const watcher = watchRefresh();
    try {
      const first = a.coordinator.refreshSession();
      const second = b.coordinator.refreshSession();
      await vi.waitFor(() => expect(watcher.requests).toHaveLength(1));
      expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(1); // B is waiting for the lock, nothing of B is on the wire
      await Promise.all([first, second]);
      expect(watcher.requests).toHaveLength(2);
    } finally {
      watcher.stop();
    }
  });

  it('many callers in each tab: one refresh per TAB (single-flight) and the tabs take turns', async () => {
    const [a, b] = [await openTab('A'), await openTab('B')];
    await signInEverywhere([a, b]);
    slowRefresh();
    const watcher = watchRefresh();
    try {
      const calls = [...Array.from({ length: 5 }, () => a.coordinator.refreshSession()), ...Array.from({ length: 5 }, () => b.coordinator.refreshSession())];
      const results = await Promise.all(calls);
      expect(watcher.requests).toHaveLength(2);
      expect(watcher.mostAtOnce).toBe(1);
      expect(new Set(results.slice(0, 5)).size).toBe(1); // the five callers of tab A share one result
      expect(new Set(results.slice(5)).size).toBe(1);
      expect(mockAuth.getSession(1).status).toBe('ACTIVE');
    } finally {
      watcher.stop();
    }
  });

  it('the problem it solves: with a "lock" that lets everybody in, the same two tabs end the session', async () => {
    const [a, b] = [await openTab('A'), await openTab('B')];
    const original = await signInEverywhere([a, b]);
    restoreLocks();
    restoreLocks = installLocks({ request: async (_name, _options, callback) => callback({}) }); // a lock that does not exclude
    gateRefreshRequests(2); // both requests are on the wire together
    const watcher = watchRefresh();
    try {
      const outcomes = await Promise.all([settle(a.coordinator.refreshSession()), settle(b.coordinator.refreshSession())]);
      expect(watcher.mostAtOnce).toBe(2);
      const failures = outcomes.filter((outcome) => !outcome.ok).map((outcome) => outcome.error.code);
      expect(failures.filter((code) => code === 'REFRESH_TOKEN_REUSED')).toHaveLength(1);
      expect(failures.every((code) => code === 'REFRESH_TOKEN_REUSED' || code === 'SESSION_ENDED')).toBe(true);
      expect(mockAuth.getSession(1).status).toBe('REVOKED');
      // A verification that happened before revocation can succeed, but neither tab can use the revoked session now.
      for (const tab of [a, b]) {
        const response = await fetch('/api/v1/me', { headers: { Authorization: 'Bearer ' + (tab.state().accessToken ?? original) } });
        expect(response.status).toBe(401);
        expect(await response.json()).toMatchObject({ error: { code: 'SESSION_ENDED' } });
      }
    } finally {
      watcher.stop();
    }
  });

  it('a tab that waits behind another holder sends nothing, then refreshes once the holder lets go', async () => {
    const b = await openTab('B');
    await signInEverywhere([b]);
    const watcher = watchRefresh();
    const release = holdLock();
    try {
      const pending = b.coordinator.refreshSession();
      await vi.waitFor(() => expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(1));
      expect(watcher.requests).toHaveLength(0);
      release();
      await pending;
      expect(watcher.requests).toHaveLength(1);
    } finally {
      watcher.stop();
    }
  });
});

describe('three tabs', () => {
  it('refresh almost together: three refreshes, one after the other, each with the cookie the previous one rotated', async () => {
    const tabs = [await openTab('A'), await openTab('B'), await openTab('C')];
    const original = await signInEverywhere(tabs);
    slowRefresh(30);
    const watcher = watchRefresh();
    try {
      const outcomes = await Promise.all(tabs.map((tab) => settle(tab.coordinator.refreshSession())));
      expect(outcomes.map((o) => o.ok)).toEqual([true, true, true]);
      expect(watcher.requests).toHaveLength(3);
      expect(watcher.mostAtOnce).toBe(1);
      expect(new Set(watcher.requests.map((r) => r.cookie)).size).toBe(3); // three different cookies: a new one every time
      expect(mockAuth.getSession(1).status).toBe('ACTIVE');
      expect(holders()).toBe(1);
      const tokens = tabs.map((tab) => tab.state().accessToken);
      expect(new Set([original, ...tokens]).size).toBe(4);
    } finally {
      watcher.stop();
    }
  });

  it('each tab receives its own verified access token', async () => {
    const tabs = [await openTab('A'), await openTab('B'), await openTab('C')];
    await signInEverywhere(tabs);
    await Promise.all(tabs.map((tab) => tab.coordinator.refreshSession()));
    for (const tab of tabs) {
      const answer = await fetch('/api/v1/me', { headers: { Authorization: `Bearer ${tab.state().accessToken}` } });
      expect(answer.status).toBe(200);
    }
  });
});

describe('one tab (the single-flight of Batch 8c-2 still holds, with the lock on)', () => {
  it.each([2, 5, 10])('%i callers: one refresh request and ONE lock grant', async (count) => {
    const tab = await openTab('A');
    await signInEverywhere([tab]);
    const watcher = watchRefresh();
    try {
      const results = await Promise.all(Array.from({ length: count }, () => tab.coordinator.refreshSession()));
      expect(watcher.requests).toHaveLength(1);
      expect(locks.events.filter((e) => e.type === 'granted')).toHaveLength(1);
      for (const result of results) expect(result).toBe(results[0]);
      expect(mockAuth.getSession(1).status).toBe('ACTIVE');
    } finally {
      watcher.stop();
    }
  });
});

describe('refresh failure: the lock is always released and the other tab is never stuck', () => {
  /** A fails with `expected`; B (queued behind A) gets its turn and its own outcome; nothing is held afterwards. */
  async function twoTabs({ prepare, expectedA, expectedB, requests = 2 }) {
    const [a, b] = [await openTab('A'), await openTab('B')];
    await signInEverywhere([a, b]);
    await prepare?.();
    const watcher = watchRefresh();
    try {
      const [fromA, fromB] = await Promise.all([settle(a.coordinator.refreshSession()), settle(b.coordinator.refreshSession())]);
      expect(fromA.ok ? 'refreshed' : fromA.error.code).toBe(expectedA);
      expect(fromB.ok ? 'refreshed' : fromB.error.code).toBe(expectedB);
      expect(watcher.requests).toHaveLength(requests);
      expect(watcher.mostAtOnce).toBe(1);
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
      expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(0);
      expect(a.coordinator.isRefreshing() || b.coordinator.isRefreshing()).toBe(false);
      return { a, b, fromA, fromB };
    } finally {
      watcher.stop();
    }
  }

  it('REFRESH_TOKEN_INVALID (no cookie)', async () => {
    await twoTabs({ prepare: () => mockAuth.clearRefreshCookie(), expectedA: 'REFRESH_TOKEN_INVALID', expectedB: 'REFRESH_TOKEN_INVALID' });
  });

  it('REFRESH_TOKEN_REUSED in the first tab: the second tab gets its answer too (the session is gone)', async () => {
    const { a, b } = await twoTabs({
      prepare: async () => {
        const stale = mockAuth.readRefreshCookie();
        await fetch('/api/v1/auth/refresh', { method: 'POST' }); // someone else rotated it
        mockAuth.setRefreshCookie(stale); // ...and an old token is presented
      },
      expectedA: 'REFRESH_TOKEN_REUSED',
      expectedB: 'REFRESH_TOKEN_INVALID',
    });
    expect(mockAuth.getSession(1).status).toBe('REVOKED');
    expect(a.state()).toMatchObject({ status: 'anonymous', sessionNotice: { reason: 'REFRESH_TOKEN_REUSED' } });
    expect(b.state()).toMatchObject({ status: 'anonymous', sessionNotice: { reason: 'REFRESH_TOKEN_INVALID' } });
  });

  it('SESSION_EXPIRED', async () => {
    await twoTabs({ prepare: () => mockAuth.authClock.advance(7 * 24 * 3600 * 1000), expectedA: 'SESSION_EXPIRED', expectedB: 'REFRESH_TOKEN_INVALID' });
  });

  it('a service 500 clears the cookie before the next tab refreshes', async () => {
    const [a, b] = [await openTab('A'), await openTab('B')];
    await signInEverywhere([a, b]);
    setScenario({ name: 'refreshServiceError', status: 500 });
    expect((await settle(a.coordinator.refreshSession())).error.code).toBe('INTERNAL_ERROR');
    setScenario('success');
    expect((await settle(b.coordinator.refreshSession())).error.code).toBe('REFRESH_TOKEN_INVALID');
    expect(mockAuth.getSession(1).status).toBe('ACTIVE');
  });

  it('a network failure in the first tab', async () => {
    await twoTabs({
      prepare: () => server.use(http.post('*/api/v1/auth/refresh', () => HttpResponse.error(), { once: true })),
      expectedA: 'NETWORK_ERROR',
      expectedB: 'refreshed',
    });
  });

  it('a caller that aborts its wait only leaves; the refresh goes on for the tab\'s other callers and the lock is released', async () => {
    const b = await openTab('B');
    await signInEverywhere([b]);
    const watcher = watchRefresh();
    const release = holdLock();
    try {
      const controller = new AbortController();
      const impatient = settle(b.coordinator.refreshSession({ signal: controller.signal }));
      const patient = b.coordinator.refreshSession();
      await vi.waitFor(() => expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(1));
      controller.abort();
      expect((await impatient).error.code).toBe('REQUEST_ABORTED');
      expect(watcher.requests).toHaveLength(0);
      release();
      await patient;
      expect(watcher.requests).toHaveLength(1);
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
    } finally {
      watcher.stop();
    }
  });

  it('a service failure holds refresh for this generation without retaining the Web Lock', async () => {
    const a = await openTab('A');
    await signInEverywhere([a]);
    setScenario({ name: 'refreshServiceError', status: 500 });
    const watcher = watchRefresh();
    try {
      await expect(a.coordinator.refreshSession()).rejects.toMatchObject({ code: 'INTERNAL_ERROR' });
      expect(mockAuth.readRefreshCookie()).toBeNull();
      setScenario('success');
      await expect(a.coordinator.refreshSession()).rejects.toMatchObject({ code: 'INTERNAL_ERROR' });
      expect(watcher.requests).toHaveLength(1);
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
      expect(a.state()).toMatchObject({ status: 'authenticated', sessionNotice: null });
      await signInEverywhere([a]);
      await a.coordinator.refreshSession();
      expect(watcher.requests).toHaveLength(2);
    } finally {
      watcher.stop();
    }
  });
});

describe('generation race across tabs', () => {
  it('logout while waiting for the lock: nothing is sent and the tab stays signed out', async () => {
    const b = await openTab('B');
    await signInEverywhere([b]);
    const watcher = watchRefresh();
    const release = holdLock();
    try {
      const pending = settle(b.coordinator.refreshSession());
      await vi.waitFor(() => expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(1));
      b.state().clearSession();
      release();
      const outcome = await pending;
      expect(outcome.error.code).toBe('REQUEST_ABORTED');
      expect(outcome.error.outcomeUncertain).toBe(false);
      expect(watcher.requests).toHaveLength(0); // the one-time cookie was not spent
      expect(b.state()).toMatchObject({ status: 'anonymous', accessToken: null, user: null });
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
    } finally {
      watcher.stop();
    }
  });

  it('another person signs in on the same tab while it waits: that person\'s token and profile are not touched', async () => {
    const b = await openTab('B');
    await signInEverywhere([b]);
    const watcher = watchRefresh();
    const release = holdLock();
    try {
      const pending = settle(b.coordinator.refreshSession());
      await vi.waitFor(() => expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(1));
      b.state().clearSession();
      b.state().setSession(sessionOf(STAFF, { accessToken: 'token-of-the-staff-member' }));
      release();
      expect((await pending).error.code).toBe('REQUEST_ABORTED');
      expect(watcher.requests).toHaveLength(0);
      expect(b.state()).toMatchObject({ status: 'authenticated', accessToken: 'token-of-the-staff-member' });
      expect(b.state().user.username).toBe('sinta_ops');
    } finally {
      watcher.stop();
    }
  });

  it('the generation changes while the lock is held and the refresh is on the wire: the answer is thrown away', async () => {
    const b = await openTab('B');
    await signInEverywhere([b]);
    slowRefresh(60);
    const watcher = watchRefresh();
    try {
      const pending = settle(b.coordinator.refreshSession());
      await vi.waitFor(() => expect(watcher.requests).toHaveLength(1)); // the lock is ours and the request is out
      expect(locks.holder(REFRESH_LOCK_NAME)).not.toBeNull();
      b.state().clearSession();
      b.state().setSession(sessionOf(STAFF, { accessToken: 'token-of-the-staff-member' }));
      const outcome = await pending;
      expect(outcome.error.code).toBe('REQUEST_ABORTED');
      expect(b.state().accessToken).toBe('token-of-the-staff-member');
      expect(b.state().user.username).toBe('sinta_ops');
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull(); // released although the answer was refused
    } finally {
      watcher.stop();
    }
  });

  it('the old session\'s late FAILURE does not sign out or change the new one', async () => {
    const b = await openTab('B');
    await signInEverywhere([b]);
    mockAuth.clearRefreshCookie();
    slowRefresh(50);
    const pending = settle(b.coordinator.refreshSession());
    await vi.waitFor(() => expect(locks.holder(REFRESH_LOCK_NAME)).not.toBeNull());
    b.state().clearSession();
    b.state().setSession(sessionOf(STAFF, { accessToken: 'token-of-the-staff-member' }));
    expect((await pending).error.code).toBe('REQUEST_ABORTED');
    expect(b.state()).toMatchObject({ status: 'authenticated', accessToken: 'token-of-the-staff-member' });
  });

  it('another tab refreshed while this one waited: this tab then refreshes with the NEWEST cookie', async () => {
    const [a, b] = [await openTab('A'), await openTab('B')];
    await signInEverywhere([a, b]);
    slowRefresh(30);
    const watcher = watchRefresh();
    try {
      const first = a.coordinator.refreshSession();
      await vi.waitFor(() => expect(watcher.requests).toHaveLength(1));
      const second = b.coordinator.refreshSession(); // arrives while A holds the lock
      await Promise.all([first, second]);
      expect(watcher.requests[1].cookie).not.toBe(watcher.requests[0].cookie);
      expect(mockAuth.readRefreshCookie()).not.toBe(watcher.requests[1].cookie); // and the jar moved on once more
      expect(mockAuth.getSession(1).status).toBe('ACTIVE');
      expect(a.state().accessToken).not.toBe(b.state().accessToken);
    } finally {
      watcher.stop();
    }
  });

  it('a waiting queue is emptied by logouts: three tabs sign out while waiting, so none of them sends anything', async () => {
    const tabs = [await openTab('A'), await openTab('B'), await openTab('C')];
    await signInEverywhere(tabs);
    const watcher = watchRefresh();
    const release = holdLock();
    try {
      const pending = tabs.map((tab) => settle(tab.coordinator.refreshSession()));
      await vi.waitFor(() => expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(3));
      for (const tab of tabs) tab.state().clearSession();
      release();
      const outcomes = await Promise.all(pending);
      expect(outcomes.map((o) => o.error.code)).toEqual(['REQUEST_ABORTED', 'REQUEST_ABORTED', 'REQUEST_ABORTED']);
      expect(watcher.requests).toHaveLength(0);
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
      expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(0);
    } finally {
      watcher.stop();
    }
  });
});

describe('without Web Locks', () => {
  it.each([
    ['navigator.locks is missing', () => installLocks(undefined)],
    ['the browser refuses to give a lock', () => installLocks({ request: async () => { throw new DOMException('no', 'SecurityError'); } })],
  ])('%s: no refresh is sent, callers share the failure and the tab ends its local context', async (_label, arrange) => {
    const a = await openTab('A');
    await signInEverywhere([a]);
    restoreLocks();
    restoreLocks = arrange();
    const cookieBefore = mockAuth.readRefreshCookie();
    const { generation: generationBefore } = a.state();
    const watcher = watchRefresh();
    try {
      const outcomes = await Promise.all(Array.from({ length: 5 }, () => settle(a.coordinator.refreshSession())));
      for (const outcome of outcomes) expect(outcome.error).toBe(outcomes[0].error);
      expect(outcomes[0].error.code).toBe('REFRESH_LOCK_UNAVAILABLE');
      expect(a.describe(outcomes[0].error)).toMatchObject({ kind: 'refreshUnavailable', endsSession: true }); // recognised, for Batch 8c-5
      expect(watcher.requests).toHaveLength(0);
      expect(mockAuth.readRefreshCookie()).toBe(cookieBefore); // the one-time cookie was not spent
      expect(a.state()).toMatchObject({ status: 'anonymous', accessToken: null, user: null, generation: generationBefore + 1, sessionNotice: { reason: 'REFRESH_LOCK_UNAVAILABLE' } });
      expect(a.coordinator.isRefreshing()).toBe(false);
    } finally {
      watcher.stop();
    }
  });

  it('two tabs without Web Locks: neither sends anything, the cookie is untouched, and the session is still alive on the server', async () => {
    const [a, b] = [await openTab('A'), await openTab('B')];
    await signInEverywhere([a, b]);
    restoreLocks();
    restoreLocks = installLocks(undefined);
    const cookieBefore = mockAuth.readRefreshCookie();
    const watcher = watchRefresh();
    try {
      const outcomes = await Promise.all([settle(a.coordinator.refreshSession()), settle(b.coordinator.refreshSession())]);
      expect(outcomes.map((o) => o.error.code)).toEqual(['REFRESH_LOCK_UNAVAILABLE', 'REFRESH_LOCK_UNAVAILABLE']);
      expect(watcher.requests).toHaveLength(0);
      expect(mockAuth.readRefreshCookie()).toBe(cookieBefore);
      expect(mockAuth.getSession(1).status).toBe('ACTIVE');
    } finally {
      watcher.stop();
    }
  });

  it('after lock refusal, an explicit new session can refresh when locks are available', async () => {
    const a = await openTab('A');
    await signInEverywhere([a]);
    let refuse = true;
    const real = locks;
    restoreLocks();
    restoreLocks = installLocks({
      request: (name, options, callback) => (refuse ? Promise.reject(new DOMException('no', 'SecurityError')) : real.request(name, options, callback)),
    });
    expect((await settle(a.coordinator.refreshSession())).error.code).toBe('REFRESH_LOCK_UNAVAILABLE');
    refuse = false;
    await signInEverywhere([a]);
    await a.coordinator.refreshSession();
  });

  it('the failure is not a refresh error: the code is its own, so a screen can tell it from REFRESH_TOKEN_* and TOKEN_EXPIRED', async () => {
    restoreLocks();
    restoreLocks = installLocks(undefined);
    const a = await openTab('A');
    await signInEverywhere([a]);
    const outcome = await settle(a.coordinator.refreshSession());
    expect(outcome.error.code).toBe('REFRESH_LOCK_UNAVAILABLE');
    expect(outcome.error.code).not.toMatch(/^REFRESH_TOKEN_|^TOKEN_/);
  });
});

describe('nothing secret travels between tabs', () => {
  it('no BroadcastChannel, no storage, no cookie access, nothing on window, no token in any lock event', async () => {
    const created = [];
    const OriginalChannel = globalThis.BroadcastChannel;
    globalThis.BroadcastChannel = class {
      constructor(name) {
        created.push(name);
      }
      postMessage() {}
      close() {}
    };
    const windowKeys = Object.keys(window);
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
    try {
      const tabs = [await openTab('A'), await openTab('B')];
      const original = await signInEverywhere(tabs);
      await Promise.all(tabs.map((tab) => tab.coordinator.refreshSession()));
      const tokens = [original, ...tabs.map((tab) => tab.state().accessToken)];

      expect(created).toEqual([]);
      expect(localStorage.length + sessionStorage.length).toBe(0);
      expect(document.cookie).toBe('');
      expect(Object.keys(window)).toEqual(windowKeys);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
      const eventsText = JSON.stringify(locks.events);
      for (const token of tokens) expect(eventsText).not.toContain(token);
      expect(new Set(locks.events.map((event) => event.name))).toEqual(new Set([REFRESH_LOCK_NAME]));
    } finally {
      globalThis.BroadcastChannel = OriginalChannel;
    }
  });
});


const loginInput = { username: 'raka_demo', password: MOCK_ONLY_SIGN_IN_PHRASE };

describe('coordinated WEB login and verify across tabs', () => {
  it.each([
    ['login', '/api/v1/auth/login'],
    ['verify', '/api/v1/auth/login/verify'],
  ])('%s starts only after refresh and identity verification release the same lock', async (operation, expectedPath) => {
    const [a, b] = [await openTab('A'), await openTab('B')];
    await signInEverywhere([a, b]);
    const challenge = operation === 'verify'
      ? await b.api.login({ ...loginInput, username: 'sinta_ops' })
      : null;
    if (challenge) expect(challenge.kind).toBe('verificationRequired');

    const entered = deferred();
    const allowMe = deferred();
    const paths = [];
    const start = ({ request }) => paths.push(new URL(request.url).pathname);
    server.events.on('request:start', start);
    server.use(http.get('*/api/v1/me', async () => {
      entered.resolve();
      await allowMe.promise;
    }, { once: true }));
    const refreshing = settle(a.coordinator.refreshSession());
    try {
      await entered.promise;
      const signingIn = settle(challenge
        ? b.api.verifyCode({ challengeId: challenge.challenge.challengeId, code: '424242' })
        : b.api.login(loginInput));

      await vi.waitFor(() => expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(1));
      expect(paths).toEqual(['/api/v1/auth/refresh', '/api/v1/me']);
      allowMe.resolve();
      expect(await refreshing).toMatchObject({ ok: true, value: { status: 'refreshed' } });
      const result = await signingIn;
      const session = challenge ? result.value : result.value?.session;
      expect(result.ok).toBe(true);
      expect(session).toMatchObject({ user: { username: challenge ? 'sinta_ops' : 'raka_demo' } });
      expect(paths).toEqual(['/api/v1/auth/refresh', '/api/v1/me', expectedPath]);
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
      expect(new Set(locks.events.map((event) => event.name))).toEqual(new Set([REFRESH_LOCK_NAME]));
    } finally {
      allowMe.resolve();
      server.events.removeListener('request:start', start);
    }
  });

  it.each([
    ['missing adapter', undefined],
    ['SecurityError', { request: async () => { throw new DOMException('refused', 'SecurityError'); } }],
  ])('%s sends no login or verify and preserves the current session', async (_label, adapter) => {
    const tab = await openTab('A');
    await signInEverywhere([tab]);
    const previous = tab.state();
    const previousCookie = mockAuth.readRefreshCookie();
    const paths = [];
    const start = ({ request }) => paths.push(new URL(request.url).pathname);
    server.events.on('request:start', start);
    restoreLocks();
    restoreLocks = installLocks(adapter);
    try {
      const calls = [
        settle(tab.api.login(loginInput)),
        settle(tab.api.verifyCode({ challengeId: 'a'.repeat(43), code: '424242' })),
      ];
      for (const result of await Promise.all(calls)) {
        expect(result.error).toMatchObject({ code: 'AUTH_LOCK_UNAVAILABLE', outcomeUncertain: false });
        expect(tab.describe(result.error)).toMatchObject({ endsSession: false, restartLogin: false });
      }
      expect(paths).toEqual([]);
      expect(tab.state()).toBe(previous);
      expect(mockAuth.readRefreshCookie()).toBe(previousCookie);
    } finally {
      server.events.removeListener('request:start', start);
    }
  });

  it.each(['abort', 'lock timeout', 'new generation'])('%s while waiting prevents login reaching the server', async (condition) => {
    const tab = await openTab('A');
    const release = holdLock();
    const previous = tab.state();
    const controller = new AbortController();
    const timer = condition === 'lock timeout' ? vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal) : null;
    const paths = [];
    const start = ({ request }) => paths.push(new URL(request.url).pathname);
    server.events.on('request:start', start);
    try {
      const waiting = settle(tab.api.login({ ...loginInput, signal: timer ? undefined : controller.signal }));
      expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(1);

      if (condition === 'new generation') {
        tab.state().setSession(sessionOf(STAFF, { accessToken: 'session-b' }));
        release();
      } else {
        controller.abort(condition === 'lock timeout' ? new DOMException('wait timed out', 'TimeoutError') : undefined);
      }

      const result = await waiting;
      expect(result.error).toMatchObject({
        code: condition === 'lock timeout' ? 'REQUEST_TIMEOUT' : 'REQUEST_ABORTED',
        outcomeUncertain: false,
      });
      expect(paths).toEqual([]);
      if (condition === 'new generation') {
        expect(tab.state()).toMatchObject({ accessToken: 'session-b', user: { userId: STAFF.userId } });
      } else {
        expect(tab.state()).toBe(previous);
      }
    } finally {
      timer?.mockRestore();
      release();
      server.events.removeListener('request:start', start);
    }
  });

  it('rejects a late login result after generation changes on the wire', async () => {
    const tab = await openTab('A');
    const entered = deferred();
    const respond = deferred();
    server.use(http.post('*/api/v1/auth/login', async () => {
      entered.resolve();
      await respond.promise;
    }, { once: true }));
    const waiting = settle(tab.api.login(loginInput));
    try {
      await entered.promise;
      tab.state().setSession(sessionOf(STAFF, { accessToken: 'session-b' }));
      respond.resolve();
      expect((await waiting).error).toMatchObject({ code: 'REQUEST_ABORTED' });
      expect(tab.state()).toMatchObject({ accessToken: 'session-b', user: { userId: STAFF.userId } });
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
    } finally {
      respond.resolve();
    }
  });

  it.each(['HTTP rejection', 'abort', 'request timeout'])('releases the acquired lock after login %s', async (failure) => {
    const [a, b] = [await openTab('A'), await openTab('B')];
    const entered = deferred();
    const finish = deferred();
    server.use(http.post('*/api/v1/auth/login', async () => {
      entered.resolve();
      await finish.promise;
      return HttpResponse.json({ error: { code: 'INVALID_CREDENTIALS', message: 'x' } }, { status: 401 });
    }, { once: true }));
    const controller = new AbortController();
    const waiting = settle(a.api.login({ ...loginInput, signal: controller.signal }));
    try {
      await entered.promise;
      if (failure === 'HTTP rejection') finish.resolve();
      if (failure === 'abort') controller.abort();
      if (failure === 'request timeout') controller.abort(new DOMException('HTTP deadline', 'TimeoutError'));
      const result = await waiting;
      const codes = { 'HTTP rejection': 'INVALID_CREDENTIALS', abort: 'REQUEST_ABORTED', 'request timeout': 'REQUEST_TIMEOUT' };
      expect(result.error).toMatchObject({ code: codes[failure] });
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
      finish.resolve();
      await expect(b.api.login(loginInput)).resolves.toMatchObject({ kind: 'signedIn' });
    } finally {
      finish.resolve();
    }
  });
});
