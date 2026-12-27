import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAuthStoreForTests, useAuthStore } from './useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import {
  DEFAULT_PREFERENCES,
  PERSISTED_PREFERENCE_KEYS,
  PREFERENCES_STORAGE_KEY,
  partializePreferences,
  sanitizePreferences,
  usePreferencesStore,
} from './usePreferencesStore.js';

const prefs = () => usePreferencesStore.getState();
const stored = () => JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? 'null');

beforeEach(async () => {
  localStorage.clear();
  usePreferencesStore.setState({ ...DEFAULT_PREFERENCES });
});

describe('initial state', () => {
  it('has the defaults', () => {
    expect(prefs()).toMatchObject({ theme: 'light', compactLayout: false, maskBalances: false });
  });

  it('the allowlist is exactly the three preferences of the guide', () => {
    expect([...PERSISTED_PREFERENCE_KEYS].sort()).toEqual(['compactLayout', 'language', 'maskBalances', 'theme']);
  });
});

describe('setPreferences', () => {
  it('updates allowlisted preferences', () => {
    prefs().setPreferences({ theme: 'dark', maskBalances: true });
    expect(prefs()).toMatchObject({ theme: 'dark', maskBalances: true, compactLayout: false });
  });

  it.each([
    [{ theme: 'neon' }],
    [{ compactLayout: 'yes' }],
    [{ maskBalances: 1 }],
    [{ accessToken: 'x' }],
    [{ unknown: true }],
    [null],
    [[]],
  ])('rejects %j and changes nothing', (changes) => {
    expect(() => prefs().setPreferences(changes)).toThrow(TypeError);
    expect(prefs()).toMatchObject(DEFAULT_PREFERENCES);
  });

  it('a change that is partly invalid is rejected as a whole', () => {
    expect(() => prefs().setPreferences({ theme: 'dark', compactLayout: 'x' })).toThrow(TypeError);
    expect(prefs().theme).toBe('light');
  });
});

describe('persistence allowlist', () => {
  it('stores only the allowlisted fields, and no function', () => {
    prefs().setPreferences({ theme: 'dark', compactLayout: true });
    expect(stored().state).toEqual({ theme: 'dark', language: 'id', compactLayout: true, maskBalances: false });
    expect(Object.keys(stored().state).sort()).toEqual([...PERSISTED_PREFERENCE_KEYS].sort());
  });

  it('a field outside the allowlist never reaches storage, even if it gets into the state', () => {
    const clean = prefs();
    usePreferencesStore.setState({ accessToken: 'secret-token', portfolio: [1, 2], note: 'private' });
    prefs().setPreferences({ maskBalances: true });
    const text = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    expect(text).not.toMatch(/secret-token|portfolio|private|accessToken/);
    usePreferencesStore.setState(clean, true); // remove the rogue fields again
  });

  it('partializePreferences picks exactly the allowlist', () => {
    expect(partializePreferences({ theme: 'dark', compactLayout: true, maskBalances: true, token: 't', setPreferences() {} })).toEqual({ theme: 'dark', compactLayout: true, maskBalances: true });
  });

  it('auth data never lands in the preferences record, and signing in or out does not touch it', () => {
    resetAuthStoreForTests();
    useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: 'tok-abc' }));
    useAuthStore.getState().clearSession();
    expect(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '').not.toMatch(/tok-abc/);
    for (let i = 0; i < localStorage.length; i += 1) expect(localStorage.getItem(localStorage.key(i))).not.toMatch(/tok-abc/);
  });
});

describe('hydration', () => {
  const rehydrate = async (record) => {
    if (record !== undefined) localStorage.setItem(PREFERENCES_STORAGE_KEY, typeof record === 'string' ? record : JSON.stringify(record));
    await usePreferencesStore.persist.rehydrate();
  };

  it('restores valid stored preferences', async () => {
    await rehydrate({ state: { theme: 'dark', compactLayout: true, maskBalances: true }, version: 1 });
    expect(prefs()).toMatchObject({ theme: 'dark', compactLayout: true, maskBalances: true });
  });

  it('follows a choice made in another tab, so an old tab never writes "shown" over "hidden"', async () => {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ state: { maskBalances: true }, version: 1 }));
    window.dispatchEvent(new StorageEvent('storage', { key: PREFERENCES_STORAGE_KEY }));
    expect(prefs().maskBalances).toBe(true);
    prefs().setPreferences({ theme: 'dark' });
    expect(JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY)).state.maskBalances).toBe(true);
  });

  it('ignores invalid values field by field and keeps valid ones', async () => {
    await rehydrate({ state: { theme: 'neon', compactLayout: true, maskBalances: 'yes' }, version: 1 });
    expect(prefs()).toMatchObject({ theme: 'light', compactLayout: true, maskBalances: false });
  });

  it('does not accept fields outside the allowlist, and never replaces the actions', async () => {
    await rehydrate({ state: { theme: 'dark', accessToken: 'evil', setPreferences: 'x', isAdmin: true }, version: 1 });
    expect(prefs()).not.toHaveProperty('accessToken');
    expect(prefs()).not.toHaveProperty('isAdmin');
    expect(typeof prefs().setPreferences).toBe('function');
    expect(prefs().theme).toBe('dark');
  });

  it.each([
    ['corrupted JSON', '{not json'],
    ['a JSON string', '"hello"'],
    ['a JSON list', '[1,2]'],
    ['JSON null', 'null'],
    ['a record without state', '{"version":1}'],
    ['a state that is not an object', '{"state":"x","version":1}'],
    ['a huge value', JSON.stringify({ state: { theme: 'x'.repeat(10_000) }, version: 1 })],
  ])('survives %s: defaults are kept and the record is removed or ignored', async (_label, record) => {
    prefs().setPreferences({ compactLayout: true });
    usePreferencesStore.setState({ ...DEFAULT_PREFERENCES });
    await rehydrate(record);
    expect(prefs()).toMatchObject(DEFAULT_PREFERENCES);
  });

  it('an old version is migrated through the same validation', async () => {
    await rehydrate({ state: { theme: 'dark', junk: 1 }, version: 0 });
    expect(prefs().theme).toBe('dark');
    expect(prefs()).not.toHaveProperty('junk');
  });

  it('a corrupted record is removed from storage', async () => {
    await rehydrate('{broken');
    expect(localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();
  });
});

describe('a broken storage never breaks the app', () => {
  it('writes that fail (storage full) are ignored', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(() => prefs().setPreferences({ theme: 'dark' })).not.toThrow();
    expect(prefs().theme).toBe('dark'); // still applied for this session
    spy.mockRestore();
  });

  it('reads that fail are ignored', async () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await expect(usePreferencesStore.persist.rehydrate()).resolves.not.toThrow();
    expect(prefs()).toMatchObject(DEFAULT_PREFERENCES);
    spy.mockRestore();
  });
});

describe('resetPreferences', () => {
  it('goes back to the defaults and forgets the stored record', () => {
    prefs().setPreferences({ theme: 'dark', compactLayout: true, maskBalances: true });
    expect(stored()).not.toBeNull();
    prefs().resetPreferences();
    expect(prefs()).toMatchObject(DEFAULT_PREFERENCES);
    expect(localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();
  });
});

describe('sanitizePreferences', () => {
  it('returns only valid allowlisted fields', () => {
    expect(sanitizePreferences({ theme: 'system', compactLayout: 3, other: 1 })).toEqual({ theme: 'system' });
    expect(sanitizePreferences(null)).toEqual({});
    expect(sanitizePreferences('x')).toEqual({});
    expect(sanitizePreferences(Object.create({ theme: 'dark' }))).toEqual({});
  });
});
