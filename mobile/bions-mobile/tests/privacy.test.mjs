/** Saldo tertutup sampai pengguna sendiri membukanya (panduan v1.3 §4.3 dan §9.1). */
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
process.env.EXPO_PUBLIC_API_BASE_URL = 'http://api.test';
const { useAuthStore } = await import('../src/store/useAuthStore.js');
const { usePreferencesStore } = await import('../src/store/usePreferencesStore.js');
const { useUiStore } = await import('../src/store/useUiStore.js');
const { store: device } = await import('./support/stub-secure-store.mjs');

const realFetch = globalThis.fetch;
const isRevealed = () => useUiStore.getState().balanceVisible;
const reveal = () => {
  useUiStore.getState().hideBalance();
  useUiStore.getState().toggleBalance();
  assert.equal(isRevealed(), true);
};
let calls;
const preferences = (hideBalances) => {
  globalThis.fetch = async (_url, init) => {
    calls.push(init.method);
    return new Response(JSON.stringify({ hideBalances }), { status: 200 });
  };
};

beforeEach(() => {
  calls = [];
  useAuthStore.setState({ status: 'signedIn', accessToken: 'tok', user: { userId: 1 } });
  usePreferencesStore.getState().reset();
  useUiStore.getState().hideBalance();
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test('a server answer never opens the balance; the eye button does', async () => {
  preferences(false);
  await usePreferencesStore.getState().load();
  assert.equal(isRevealed(), false);
  useUiStore.getState().toggleBalance();
  assert.equal(isRevealed(), true);
});

test('hiding is local: it sends no preference update', () => {
  preferences(false);
  reveal();
  useUiStore.getState().hideBalance();
  assert.equal(isRevealed(), false);
  assert.deepEqual(calls, []);
});

test('turning the setting on closes an open balance, also when it arrives late', async () => {
  reveal();
  preferences(true);
  await usePreferencesStore.getState().load();
  assert.equal(isRevealed(), false);
});

test('signing out or changing person closes the balance', () => {
  reveal();
  useAuthStore.setState({ user: { userId: 1, username: 'sama' } });
  assert.equal(isRevealed(), true, 'a profile refresh is not a new person');
  useAuthStore.setState({ user: { userId: 2 } });
  assert.equal(isRevealed(), false);
  reveal();
  useAuthStore.setState({ status: 'signedOut', user: null, accessToken: null });
  assert.equal(isRevealed(), false);
});

test('compact rows stay on this phone: nothing is sent, and signing out keeps the choice', () => {
  const before = useUiStore.getState();
  useUiStore.getState().setCompactRows(true);
  assert.equal(useUiStore.getState().prefs.compactRows, true);
  assert.equal(before.prefs.compactRows, false, 'Immer publishes a new object and leaves the old one alone');
  assert.deepEqual(JSON.parse(device.get('bions.compactRows')).state, { prefs: { compactRows: true, orderNotices: false } }, 'the open balance is not kept');
  useAuthStore.setState({ status: 'signedOut', user: null, accessToken: null });
  assert.equal(useUiStore.getState().prefs.compactRows, true);
  assert.deepEqual(calls, []);
  useUiStore.getState().setCompactRows(false);
});
