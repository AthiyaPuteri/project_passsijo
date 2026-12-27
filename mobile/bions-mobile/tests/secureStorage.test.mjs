/** Refresh token di store Zustand: hanya token itu yang disimpan, dan keluar tidak pernah menyisakannya (guide v1.3 §8.3). */
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
process.env.EXPO_PUBLIC_API_BASE_URL = 'http://api.test';
const { useAuthStore } = await import('../src/store/useAuthStore.js');
const { usePreferencesStore } = await import('../src/store/usePreferencesStore.js');
const { useUiStore } = await import('../src/store/useUiStore.js');
const { savePdfAndShare } = await import('../src/services/pdfFile.js');
await import('../src/query/queryClient.js');
const { fails, options, store } = await import('./support/stub-secure-store.mjs');
const { Paths } = await import('./support/stub-expo-file-system.mjs');

const TOKEN = 'bions.refreshToken';
const realFetch = globalThis.fetch;
const json = (status, body) => new Response(JSON.stringify(body), { status });
const state = () => useAuthStore.getState();
const signedIn = { accessToken: 'at1', refreshToken: 'rt1', user: { userId: 1, username: 'budi', email: 'b@x.test' } };

beforeEach(() => {
  store.clear();
  fails.clear();
  useAuthStore.setState({ status: 'checking', user: null, accessToken: null, refreshToken: undefined, notice: null });
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test('opening the app reads the saved token and never wipes it before that', async () => {
  store.set(TOKEN, 'rt0');
  useAuthStore.setState({ notice: null });
  let sent;
  globalThis.fetch = async (url, init) => {
    if (!String(url).endsWith('/auth/refresh')) return json(200, signedIn.user);
    sent = JSON.parse(init.body).refreshToken;
    return json(200, signedIn);
  };
  await state().restore();
  assert.equal(sent, 'rt0');
  assert.equal(state().status, 'signedIn');
  assert.equal(store.get(TOKEN), 'rt1');
});

test('only the refresh token reaches the phone, readable on this phone only', async () => {
  globalThis.fetch = async () => json(200, signedIn);
  await state().login({ username: 'budi', password: 'rahasia' });
  assert.doesNotMatch([...store.values()].join(' '), /at1|budi|b@x|rahasia/, 'no access token, name, e-mail or password');
  assert.equal(store.get(TOKEN), 'rt1');
  assert.equal(options.get(TOKEN).keychainAccessible, 'THIS_DEVICE');
  assert.equal(options.get('bions.deviceKey').keychainAccessible, 'THIS_DEVICE');
});

test('a phone that was removed from the account signs in again as a new device; any other refusal keeps its key', async () => {
  store.set('bions.deviceKey', 'old-key');
  const used = [];
  const answer = (status, body) => {
    globalThis.fetch = async (_url, init) => {
      used.push(JSON.parse(init.body).deviceKey);
      return json(status, body);
    };
  };
  const signIn = () => state().login({ username: 'budi', password: 'rahasia' });
  answer(401, { error: { code: 'INVALID_CREDENTIALS' } });
  await assert.rejects(signIn());
  answer(403, { error: { code: 'DEVICE_REVOKED' } });
  await assert.rejects(signIn(), { code: 'DEVICE_REVOKED' });
  answer(202, { status: 'CODE_REQUIRED', challengeId: 'c' });
  await signIn();
  assert.deepEqual(used.slice(0, 2), ['old-key', 'old-key']);
  assert.notEqual(used[2], 'old-key');
  assert.equal(store.get('bions.deviceKey'), used[2]);
});

test('a phone that can not read its storage may try again, and leaving still clears it', async () => {
  store.set(TOKEN, 'rt0');
  fails.add('getItemAsync');
  await state().restore();
  assert.equal(state().status, 'restoreFailed');
  assert.equal(store.get(TOKEN), 'rt0');
  fails.clear();
  let ended;
  globalThis.fetch = async (url, init) => {
    if (!String(url).endsWith('/auth/refresh')) return new Response(null, { status: 204 });
    ended = JSON.parse(init.body).refreshToken;
    return json(200, signedIn);
  };
  await state().logout();
  assert.equal(store.has(TOKEN), false);
  assert.equal(ended, 'rt0', 'the session is still ended on the server');
  assert.equal(state().notice, null);
});

test('signing out with a token that stays unreadable says the server may not know', async () => {
  store.set(TOKEN, 'rt0');
  fails.add('getItemAsync');
  await state().restore();
  await state().logout();
  assert.equal(state().notice, 'logoutUnconfirmed');
});

test('display choices of the previous app version are still read', async () => {
  store.set('bions.display', JSON.stringify({ theme: 'DARK', languageCode: 'en', textScale: 1.25, unsaved: { theme: 'DARK' } }));
  store.set('bions.compactRows', 'true');
  usePreferencesStore.getState().restoreDisplay();
  useUiStore.persist.rehydrate();
  const { theme, languageCode, textScale, unsaved } = usePreferencesStore.getState();
  assert.deepEqual({ theme, languageCode, textScale, unsaved }, { theme: 'DARK', languageCode: 'en', textScale: 1.25, unsaved: { theme: 'DARK' } });
  assert.equal(useUiStore.getState().prefs.compactRows, true);
});

test('a token that can not be deleted is emptied, so the next start is signed out', async () => {
  useAuthStore.setState({ ...signedIn, status: 'signedIn' });
  fails.add('deleteItemAsync');
  globalThis.fetch = async () => {
    throw new TypeError('offline');
  };
  await state().logout();
  await state().restore();
  assert.equal(state().status, 'signedOut');
});

test('a sign-in whose token can not be saved fails and leaves nothing behind', async () => {
  store.set('bions.deviceKey', 'k');
  fails.add('setItemAsync');
  globalThis.fetch = async () => json(200, signedIn);
  await assert.rejects(state().login({ username: 'budi', password: 'rahasia' }));
  assert.notEqual(state().status, 'signedIn');
  assert.equal(state().refreshToken, null);
});

for (const status of ['signedIn', 'restoreFailed']) test(`signing out from ${status} deletes the PDFs that were opened`, async () => {
  useAuthStore.setState({ ...signedIn, status });
  await savePdfAndShare({ bytes: new Uint8Array(3), fileName: 'laporan-1.pdf', dialogTitle: 'x' });
  assert.equal(Paths.cache.list().length, 1);
  useAuthStore.setState({ status: 'signedOut', user: null, accessToken: null, refreshToken: null });
  assert.equal(Paths.cache.list().length, 0);
});
