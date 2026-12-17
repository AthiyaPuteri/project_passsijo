// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { createFakeLockManager, installLocks } from '../test/fakeLocks.js';
import { appLock } from './authRefreshSetup.js';
import { createRefreshLock, REFRESH_LOCK_NAME } from './refreshLock.js';
import { readSignOutMarker, removeSignOutMarker, SIGN_OUT_MARKER_KEY, writeSignOutMarker } from './signOutMarker.js';

let manager;
let restoreLocks;

beforeEach(() => {
  localStorage.clear();
  manager = createFakeLockManager();
  restoreLocks = installLocks(manager);
  resetAuthStoreForTests();
});

afterEach(() => {
  restoreLocks();
  vi.restoreAllMocks();
  localStorage.clear();
  resetAuthStoreForTests();
});

// Test-only consumer. The double is called after a successful write under the caller's lock.
function advanceAfterWrite(next) {
  return appLock.runExclusive(() => {
    const result = writeSignOutMarker();
    return result.status === 'written' ? next() : result;
  }, { operation: 'logout' });
}

describe('caller-owned shared lock', () => {
  it('serializes two tabs and leaves the marker visible to the queued reader', async () => {
    const otherTab = createRefreshLock({ locks: manager });
    const hold = Promise.withResolvers();
    const order = [];
    const writer = appLock.runExclusive(async () => {
      order.push('write');
      const result = writeSignOutMarker();
      await hold.promise;
      order.push('writer complete');
      return result;
    }, { operation: 'logout' });
    const reader = otherTab.runExclusive(() => {
      order.push('read');
      return readSignOutMarker();
    });
    try {
      expect(order).toEqual(['write']);
      expect(manager.waiting(REFRESH_LOCK_NAME)).toBe(1);
      hold.resolve();
      const written = await writer;
      expect(await reader).toEqual({ status: 'valid', marker: written.marker, allowsAutomaticRecovery: false });
      expect(written.status).toBe('written');
      expect(order).toEqual(['write', 'writer complete', 'read']);
      expect(manager.events.map(({ name, type }) => [name, type])).toEqual(
        ['requested', 'granted', 'requested', 'released', 'granted', 'released'].map((type) => [REFRESH_LOCK_NAME, type]),
      );
      expect(manager.holder(REFRESH_LOCK_NAME)).toBeNull();
    } finally {
      hold.resolve();
    }
  });

  it.each([
    ['unavailable locks', null],
    ['SecurityError', { request: () => { throw new DOMException('denied', 'SecurityError'); } }],
  ])('%s never runs the mutation callback', async (_label, locks) => {
    const lock = createRefreshLock({ locks });
    const mutation = vi.fn(writeSignOutMarker);
    await expect(lock.runExclusive(mutation, { operation: 'logout' })).rejects.toMatchObject({ code: 'AUTH_LOCK_UNAVAILABLE' });
    expect(mutation).not.toHaveBeenCalled();
    expect(localStorage.getItem(SIGN_OUT_MARKER_KEY)).toBeNull();
  });

  it('lock timeout never starts the queued mutation, including after the holder releases', async () => {
    const hold = Promise.withResolvers();
    const first = appLock.runExclusive(() => hold.promise);
    const impatientTab = createRefreshLock({ locks: manager, waitLimitMs: 20 });
    const mutation = vi.fn(removeSignOutMarker);
    try {
      await expect(impatientTab.runExclusive(mutation, { operation: 'logout' }))
        .rejects.toMatchObject({ code: 'REQUEST_TIMEOUT', outcomeUncertain: false });
      expect(manager.waiting(REFRESH_LOCK_NAME)).toBe(0);
    } finally {
      hold.resolve();
      await first;
    }
    expect(mutation).not.toHaveBeenCalled();
    expect(manager.holder(REFRESH_LOCK_NAME)).toBeNull();
  });
});

describe('lifecycle preparation with doubles', () => {
  it('lets the caller proceed after a confirmed write and retains the marker after an uncertain outcome', async () => {
    const logout = vi.fn(() => {
      expect(manager.holder(REFRESH_LOCK_NAME)).not.toBeNull();
      expect(readSignOutMarker().status).toBe('valid');
      return Promise.reject(new DOMException('request already sent', 'TimeoutError'));
    });
    await expect(advanceAfterWrite(logout)).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(logout).toHaveBeenCalledTimes(1);
    expect(manager.holder(REFRESH_LOCK_NAME)).toBeNull();
    expect(await appLock.runExclusive(readSignOutMarker)).toMatchObject({ status: 'valid', allowsAutomaticRecovery: false });
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('aborts before the logout double when marker write fails and preserves auth state', async () => {
    useAuthStore.getState().setSession(sessionOf(CUSTOMER));
    const previous = useAuthStore.getState();
    const logout = vi.fn();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    expect(await advanceAfterWrite(logout)).toEqual({ status: 'unavailable', reason: 'QUOTA_EXCEEDED' });
    expect(logout).not.toHaveBeenCalled();
    expect(useAuthStore.getState()).toBe(previous);
    expect(manager.holder(REFRESH_LOCK_NAME)).toBeNull();
  });

  it('returns the actual remove failure and keeps blocking recovery', async () => {
    await appLock.runExclusive(writeSignOutMarker, { operation: 'logout' });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
    expect(await appLock.runExclusive(removeSignOutMarker, { operation: 'logout' })).toEqual({
      status: 'unavailable', reason: 'SECURITY_ERROR',
    });
    expect(await appLock.runExclusive(readSignOutMarker)).toMatchObject({ status: 'valid', allowsAutomaticRecovery: false });
  });

  it('standalone marker operations neither send logout nor start refresh or change auth state', async () => {
    useAuthStore.getState().setSession(sessionOf(CUSTOMER));
    const previous = useAuthStore.getState();
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected auth request'));
    expect(await appLock.runExclusive(() => {
      const written = writeSignOutMarker();
      const read = readSignOutMarker();
      const removed = removeSignOutMarker();
      return [written.status, read.status, removed.status];
    }, { operation: 'logout' })).toEqual(['written', 'valid', 'removed']);
    expect(network).not.toHaveBeenCalled();
    expect(useAuthStore.getState()).toBe(previous);
  });
});
