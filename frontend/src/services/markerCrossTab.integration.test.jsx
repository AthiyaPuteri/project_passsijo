// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../mocks/auth/index.js';
import { MOCK_ONLY_SIGN_IN_PHRASE } from '../mocks/auth/credentials.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { createFakeLockManager, installLocks } from '../test/fakeLocks.js';
import { setupMockServer } from '../test/mockServer.js';
import { getSignInFlow } from './authServices.js';
import { REFRESH_LOCK_NAME } from './refreshLock.js';
import { SIGN_OUT_MARKER_KEY } from './signOutMarker.js';

/**
 * Batch 8g-2, marker anomaly of 8g-1 (jsdom with a fake lock manager; the same facts were reproduced in two real browser tabs).
 * What the contract does with the marker around a sign-in that waits for the cross-tab lock:
 *   - a successful sign-in removes the marker when it installs the session, whoever wrote it and whenever it was written,
 *     because the marker belongs to the BROWSER, not to a session; and the removal runs inside the lock, after the identity check;
 *   - a sign-in that fails (or is refused) leaves it alone.
 * A marker written by a real sign-out cannot appear between the login request and the removal: both run inside the one lock.
 */

setupMockServer();

const MARKER = () => JSON.stringify({ v: 1, at: new Date().toISOString() });
let manager;
let restoreLocks;

beforeEach(() => {
  resetAuthStoreForTests();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  localStorage.clear();
  manager = createFakeLockManager();
  restoreLocks = installLocks(manager);
  useAuthStore.getState().markAnonymous();
});

afterEach(() => {
  resetAuthStoreForTests();
  restoreLocks();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  localStorage.clear();
});

/** Another tab holds the shared lock until `release()` is called. */
async function otherTabHoldsLock() {
  let release;
  let held;
  const acquired = new Promise((resolve) => { held = resolve; });
  manager.request(REFRESH_LOCK_NAME, { mode: 'exclusive' }, () => new Promise((resolve) => { release = resolve; held(); }));
  await acquired;
  return () => release();
}

describe('the sign-out marker around a sign-in that waits for the lock', () => {
  it('a marker present while the sign-in waits is removed when that sign-in succeeds (the marker belongs to the browser)', async () => {
    const release = await otherTabHoldsLock();
    const pending = getSignInFlow().signIn({ username: 'raka_demo', password: MOCK_ONLY_SIGN_IN_PHRASE });
    await act(async () => { await Promise.resolve(); });
    localStorage.setItem(SIGN_OUT_MARKER_KEY, MARKER()); // written by something else while the sign-in is queued
    expect(useAuthStore.getState().status).toBe('anonymous');
    release();
    await act(async () => { await expect(pending).resolves.toMatchObject({ kind: 'signedIn' }); });
    expect(localStorage.getItem(SIGN_OUT_MARKER_KEY)).toBeNull();
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('a sign-in that fails leaves the marker alone', async () => {
    localStorage.setItem(SIGN_OUT_MARKER_KEY, MARKER());
    await act(async () => {
      await expect(getSignInFlow().signIn({ username: 'raka_demo', password: 'not-the-phrase' })).rejects.toBeTruthy();
    });
    expect(localStorage.getItem(SIGN_OUT_MARKER_KEY)).not.toBeNull();
    expect(useAuthStore.getState().status).toBe('anonymous');
  });

});
