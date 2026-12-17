// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../mocks/auth/index.js';
import { MOCK_ONLY_SIGN_IN_PHRASE } from '../mocks/auth/credentials.js';
import { server } from '../mocks/server.js';
import { CUSTOMER, STAFF, sessionOf } from '../test/authFixtures.js';
import { createFakeLockManager, installLocks } from '../test/fakeLocks.js';
import { setupMockServer } from '../test/mockServer.js';
import { REFRESH_LOCK_NAME } from './refreshLock.js';
import { SIGN_OUT_MARKER_KEY } from './signOutMarker.js';

/**
 * Batch 8g-3b (FE-BE-01): an ACTIVE refresh reads the sign-out marker inside the refresh critical section.
 * "Tabs" here are independent module sets in one jsdom process that share localStorage, the mock cookie jar and the fake lock
 * manager (same harness as refreshCrossTab.test.js). This is jsdom evidence, not a browser; the real two-tab check is in the batch doc.
 */
setupMockServer();
const settle = (promise) => promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
const deferred = () => {
  const d = {};
  d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
  return d;
};
const MARKER = (at = new Date().toISOString()) => JSON.stringify({ v: 1, at });
const NOTICE = 'Sesi tidak dapat diperbarui karena proses keluar belum selesai di browser ini. Masuk lagi untuk melanjutkan.';

let locks;
let restoreLocks;
beforeEach(() => {
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  localStorage.clear();
  locks = createFakeLockManager();
  restoreLocks = installLocks(locks);
});
afterEach(() => {
  restoreLocks();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  localStorage.clear();
});

async function openTab() {
  vi.resetModules();
  const [{ useAuthStore }, setup] = await Promise.all([import('../stores/useAuthStore.js'), import('./authRefreshSetup.js')]);
  return { store: useAuthStore, coordinator: setup.getRefreshCoordinator(), state: () => useAuthStore.getState() };
}

async function signIn(tab, user = CUSTOMER) {
  const response = await fetch('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'raka_demo', password: MOCK_ONLY_SIGN_IN_PHRASE, clientType: 'WEB' }),
  });
  const { accessToken } = await response.json();
  tab.state().setSession(sessionOf(user, { accessToken }));
  return accessToken;
}

function watch() {
  const seen = { refresh: 0, me: 0, logout: 0 };
  const onStart = ({ request }) => {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/v1/auth/refresh') seen.refresh += 1;
    if (pathname === '/api/v1/me') seen.me += 1;
    if (pathname === '/api/v1/auth/logout') seen.logout += 1;
  };
  server.events.on('request:start', onStart);
  return { seen, stop: () => server.events.removeListener('request:start', onStart) };
}

function holdLock() {
  const release = deferred();
  void locks.request(REFRESH_LOCK_NAME, () => release.promise);
  return release.resolve;
}

describe('marker absent: the verified refresh is what it was', () => {
  it('sends one refresh, verifies the identity with /me, installs the new token, and leaves the marker absent', async () => {
    const tab = await openTab();
    const before = await signIn(tab);
    const w = watch();
    try {
      const outcome = await settle(tab.coordinator.refreshSession());
      expect(outcome.ok).toBe(true);
      expect(w.seen).toEqual({ refresh: 1, me: 1, logout: 0 });
      expect(tab.state()).toMatchObject({ status: 'authenticated', sessionNotice: null });
      expect(tab.state().accessToken).not.toBe(before);
      expect(localStorage.getItem(SIGN_OUT_MARKER_KEY)).toBeNull();
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
    } finally {
      w.stop();
    }
  });
});

describe('a marker blocks the refresh before anything is sent', () => {
  it.each([
    ['valid', () => MARKER()],
    ['stale (older than the marker lifetime)', () => MARKER(new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString())],
    ['malformed (not JSON)', () => 'garbage'],
    ['malformed (wrong shape)', () => JSON.stringify({ v: 1, at: 12345, extra: true })],
  ])('%s: no POST, no /me, no logout; this tab ends its local session once, with the safe notice; the marker is untouched', async (_name, make) => {
    const tab = await openTab();
    await signIn(tab);
    const marker = make();
    localStorage.setItem(SIGN_OUT_MARKER_KEY, marker);
    const generationBefore = tab.state().generation;
    const w = watch();
    try {
      const outcome = await settle(tab.coordinator.refreshSession());
      expect(outcome.ok).toBe(false);
      expect(outcome.error).toMatchObject({ code: 'REFRESH_SIGN_OUT_PENDING', status: null, outcomeUncertain: false });
      expect(w.seen).toEqual({ refresh: 0, me: 0, logout: 0 });
      expect(tab.state()).toMatchObject({ status: 'anonymous', user: null, accessToken: null, generation: generationBefore + 1 });
      expect(tab.state().sessionNotice).toMatchObject({ kind: 'sessionEnded', reason: 'REFRESH_SIGN_OUT_PENDING', message: NOTICE, generation: generationBefore + 1 });
      expect(localStorage.getItem(SIGN_OUT_MARKER_KEY)).toBe(marker); // never removed or rewritten here
      expect(locks.holder(REFRESH_LOCK_NAME)).toBeNull();
      expect(mockAuth.readRefreshCookie()).not.toBeNull(); // the cookie was not touched by this tab
    } finally {
      w.stop();
    }
  });

  it('the notice claims nothing about another tab, the server, the cookie or other devices', async () => {
    const tab = await openTab();
    await signIn(tab);
    localStorage.setItem(SIGN_OUT_MARKER_KEY, MARKER());
    await settle(tab.coordinator.refreshSession());
    expect(tab.state().sessionNotice.message).not.toMatch(/tab|server|cookie|perangkat|semua|dicabut|logout/i);
  });

  it('no automatic retry: another need for a refresh sends nothing, and the second call finds nobody signed in (no second notice)', async () => {
    const tab = await openTab();
    await signIn(tab);
    localStorage.setItem(SIGN_OUT_MARKER_KEY, MARKER());
    const w = watch();
    try {
      await settle(tab.coordinator.refreshSession());
      const notice = tab.state().sessionNotice;
      const generation = tab.state().generation;
      const again = await settle(tab.coordinator.refreshSession());
      expect(again.error.code).toBe('REQUEST_ABORTED');
      await new Promise((resolve) => setTimeout(resolve, 40));
      expect(w.seen.refresh).toBe(0);
      expect(tab.state().sessionNotice).toBe(notice); // the same object: no duplicate notice
      expect(tab.state().generation).toBe(generation); // no second termination
    } finally {
      w.stop();
    }
  });
});

describe('storage that can not be read: fail closed, without ending the session', () => {
  it.each(['SecurityError', 'QuotaExceededError'])('%s: no POST; the session stays; no notice; the next need works once storage is back', async (name) => {
    const tab = await openTab();
    await signIn(tab);
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('no', name); });
    const w = watch();
    try {
      const outcome = await settle(tab.coordinator.refreshSession());
      expect(outcome.error).toMatchObject({ code: 'REFRESH_MARKER_UNAVAILABLE', status: null });
      expect(w.seen.refresh).toBe(0);
      expect(tab.state()).toMatchObject({ status: 'authenticated', sessionNotice: null });
      spy.mockRestore();
      expect((await settle(tab.coordinator.refreshSession())).ok).toBe(true); // asked again by a new need, not retried by itself
      expect(w.seen.refresh).toBe(1);
    } finally {
      w.stop();
    }
  });
});

describe('the marker appears, and the generation changes, while the tab waits for the lock', () => {
  it('a marker written while the tab waits is read once the lock is ours: nothing is sent', async () => {
    const tab = await openTab();
    await signIn(tab);
    const w = watch();
    const release = holdLock();
    try {
      const pending = settle(tab.coordinator.refreshSession());
      await vi.waitFor(() => expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(1));
      localStorage.setItem(SIGN_OUT_MARKER_KEY, MARKER()); // another tab finished a sign-out with an unknown result
      release();
      expect((await pending).error.code).toBe('REFRESH_SIGN_OUT_PENDING');
      expect(w.seen).toEqual({ refresh: 0, me: 0, logout: 0 });
      expect(tab.state().status).toBe('anonymous');
    } finally {
      w.stop();
    }
  });

  it('another person signs in on this tab while it waits: the marker never ends THAT session (the stale refresh stops at the generation check)', async () => {
    const tab = await openTab();
    await signIn(tab);
    const w = watch();
    const release = holdLock();
    try {
      const pending = settle(tab.coordinator.refreshSession());
      await vi.waitFor(() => expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(1));
      tab.state().clearSession();
      tab.state().setSession(sessionOf(STAFF, { accessToken: 'token-of-the-staff-member' }));
      localStorage.setItem(SIGN_OUT_MARKER_KEY, MARKER());
      release();
      expect((await pending).error.code).toBe('REQUEST_ABORTED'); // not the marker error: the generation was checked first
      expect(w.seen.refresh).toBe(0);
      expect(tab.state()).toMatchObject({ status: 'authenticated', accessToken: 'token-of-the-staff-member', sessionNotice: null });
      expect(tab.state().user.username).toBe('sinta_ops');
      expect(localStorage.getItem(SIGN_OUT_MARKER_KEY)).not.toBeNull();
    } finally {
      w.stop();
    }
  });

  it('a session that ends while waiting is not ended again by the marker', async () => {
    const tab = await openTab();
    await signIn(tab);
    const release = holdLock();
    const pending = settle(tab.coordinator.refreshSession());
    await vi.waitFor(() => expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(1));
    tab.state().clearSession();
    const generation = tab.state().generation;
    localStorage.setItem(SIGN_OUT_MARKER_KEY, MARKER());
    release();
    await pending;
    expect(tab.state()).toMatchObject({ status: 'anonymous', sessionNotice: null, generation });
  });
});

describe('R4: a verification that is still pending when the marker appears', () => {
  it('the same gate applies: no second POST, no /me, the pending token is never installed, and the session ends once', async () => {
    const tab = await openTab();
    await signIn(tab);
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } }, { status: 503 }), { once: true }));
    const w = watch();
    try {
      const first = await settle(tab.coordinator.refreshSession());
      expect(first.ok).toBe(false); // /me failed temporarily: the new token is pending verification, the session stays
      expect(tab.state().status).toBe('authenticated');
      expect(w.seen).toMatchObject({ refresh: 1, me: 1 });
      const tokenBefore = tab.state().accessToken;

      localStorage.setItem(SIGN_OUT_MARKER_KEY, MARKER());
      const second = await settle(tab.coordinator.refreshSession());
      expect(second.error.code).toBe('REFRESH_SIGN_OUT_PENDING');
      expect(w.seen).toMatchObject({ refresh: 1, me: 1, logout: 0 }); // nothing more was sent
      expect(tab.state()).toMatchObject({ status: 'anonymous', accessToken: null });
      expect(tab.state().accessToken).not.toBe(tokenBefore);
      expect(tab.state().sessionNotice).toMatchObject({ kind: 'sessionEnded', reason: 'REFRESH_SIGN_OUT_PENDING' });
    } finally {
      w.stop();
    }
  });

  it('marker absent: the pending verification continues as before (one /me more, still one POST)', async () => {
    const tab = await openTab();
    await signIn(tab);
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } }, { status: 503 }), { once: true }));
    const w = watch();
    try {
      await settle(tab.coordinator.refreshSession());
      const second = await settle(tab.coordinator.refreshSession());
      expect(second.ok).toBe(true);
      expect(w.seen).toMatchObject({ refresh: 1, me: 2 });
      expect(tab.state().status).toBe('authenticated');
    } finally {
      w.stop();
    }
  });
});
