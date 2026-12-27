import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.EXPO_PUBLIC_API_BASE_URL = 'http://api.test';
const { useAuthStore } = await import('../src/store/useAuthStore.js');
const { usePreferencesStore } = await import('../src/store/usePreferencesStore.js');
const { getLanguage, setLanguage } = await import('../src/i18n/language.js');
const { store: device } = await import('./support/stub-secure-store.mjs');

const realFetch = globalThis.fetch;
const DEFAULTS = { theme: 'SYSTEM', languageCode: 'id', textScale: 1, unsaved: {} };
const ACCOUNT = { languageCode: 'en', hideBalances: false, textScale: 1.25, theme: 'DARK' };
let calls;

const json = (status, body) => new Response(JSON.stringify(body), { status });
const failure = () => json(422, { error: { code: 'VALIDATION_ERROR', message: 'x' } });
function fakeFetch(handler) {
  globalThis.fetch = async (url, init) => {
    const call = { method: init.method, body: init.body ? JSON.parse(init.body) : undefined };
    calls.push(call);
    return handler(call);
  };
}
const state = () => usePreferencesStore.getState();
const shown = () => ({ theme: state().theme, languageCode: state().languageCode, textScale: state().textScale });
const onDevice = () => JSON.parse(device.get('bions.display')).state;
const puts = () => calls.filter((call) => call.method === 'PUT').map((call) => call.body);

beforeEach(() => {
  calls = [];
  device.clear();
  setLanguage('id');
  useAuthStore.setState({ status: 'signedIn', accessToken: 'tok', user: { userId: 1 } });
  state().reset();
  usePreferencesStore.setState(DEFAULTS);
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test('the account decides theme, language and text size after signing in', async () => {
  fakeFetch(() => json(200, ACCOUNT));
  await state().load();
  assert.deepEqual(shown(), { theme: 'DARK', languageCode: 'en', textScale: 1.25 });
  assert.equal(getLanguage(), 'en');
  assert.deepEqual(puts(), [], 'nothing to save');
  assert.equal(onDevice().theme, 'DARK');
});

test('values the app does not know are ignored', async () => {
  fakeFetch(() => json(200, { ...ACCOUNT, languageCode: 'fr', theme: 'SEPIA', textScale: 9 }));
  await state().load();
  assert.deepEqual(shown(), { theme: 'SYSTEM', languageCode: 'id', textScale: 1 });
});

test('a choice shows at once and only the changed field is sent', async () => {
  let answer;
  fakeFetch(() => new Promise((resolve) => (answer = () => resolve(json(200, ACCOUNT)))));
  const saving = state().saveDisplay({ theme: 'DARK' });
  assert.equal(state().theme, 'DARK', 'before the server answers');
  while (!answer) await new Promise((resolve) => setTimeout(resolve, 1));
  answer();
  await saving;
  assert.deepEqual(puts(), [{ theme: 'DARK' }]);
});

test('a refused choice goes back, on screen and on the device, and the caller is told', async () => {
  fakeFetch(failure);
  await assert.rejects(state().saveDisplay({ languageCode: 'en' }));
  assert.equal(state().languageCode, 'id');
  assert.equal(getLanguage(), 'id');
  assert.equal(onDevice().languageCode, 'id');
});

test('a refused choice does not undo a newer one', async () => {
  const answers = [];
  fakeFetch(() => new Promise((resolve) => answers.push(resolve)));
  const first = state().saveDisplay({ theme: 'DARK' });
  const second = state().saveDisplay({ theme: 'LIGHT' });
  while (answers.length < 2) await new Promise((resolve) => setTimeout(resolve, 1));
  answers[0](failure());
  await assert.rejects(first);
  assert.equal(state().theme, 'LIGHT');
  answers[1](json(200, ACCOUNT));
  await second;
  assert.equal(state().theme, 'LIGHT');
});

test('a choice made while loading is not overwritten by the older answer', async () => {
  let answerGet;
  fakeFetch((call) =>
    call.method === 'GET' ? new Promise((resolve) => (answerGet = resolve)) : json(200, { ...ACCOUNT, theme: 'LIGHT' }),
  );
  const loading = state().load();
  while (!answerGet) await new Promise((resolve) => setTimeout(resolve, 1));
  await state().saveDisplay({ theme: 'LIGHT' });
  answerGet(json(200, ACCOUNT));
  await loading;
  assert.equal(state().theme, 'LIGHT');
});

test('a choice on the sign-in screen is saved to the account that signs in next', async () => {
  useAuthStore.setState({ status: 'signedOut', accessToken: null, user: null });
  fakeFetch(() => json(200, ACCOUNT));
  await state().saveDisplay({ languageCode: 'en' });
  assert.equal(calls.length, 0, 'no account yet');
  assert.deepEqual(state().unsaved, { languageCode: 'en' });

  useAuthStore.setState({ status: 'signedIn', accessToken: 'tok', user: { userId: 1 } });
  fakeFetch(() => json(200, { ...ACCOUNT, languageCode: 'id' }));
  await state().load();
  assert.deepEqual(shown(), { theme: 'DARK', languageCode: 'en', textScale: 1.25 });
  assert.deepEqual(puts(), [{ languageCode: 'en' }]);
  assert.deepEqual(state().unsaved, {});
});

test('the sign-in screen choice stays waiting when saving it fails', async () => {
  usePreferencesStore.setState({ languageCode: 'en', unsaved: { languageCode: 'en' } });
  fakeFetch((call) => (call.method === 'GET' ? json(200, { ...ACCOUNT, languageCode: 'id' }) : failure()));
  await state().load();
  assert.equal(state().status, 'ready');
  assert.equal(state().languageCode, 'en');
  assert.deepEqual(state().unsaved, { languageCode: 'en' });
});

test('signing out forgets the account but keeps the display', async () => {
  fakeFetch(() => json(200, { ...ACCOUNT, hideBalances: true }));
  await state().load();
  useAuthStore.setState({ status: 'signedOut', accessToken: null, user: null });
  assert.equal(state().status, 'idle');
  assert.equal(state().hideBalances, false);
  assert.equal(state().theme, 'DARK');
});

test('the device copy is used before the account is known; a broken copy is ignored', () => {
  const saved = { theme: 'DARK', languageCode: 'en', textScale: 1.25, unsaved: { theme: 'SEPIA' } };
  device.set('bions.display', JSON.stringify({ state: saved, version: 0 }));
  state().restoreDisplay();
  assert.deepEqual(shown(), { theme: 'DARK', languageCode: 'en', textScale: 1.25 });
  assert.equal(getLanguage(), 'en');
  assert.deepEqual(state().unsaved, {}, 'unknown values are dropped');

  usePreferencesStore.setState(DEFAULTS);
  device.set('bions.display', '{rusak');
  state().restoreDisplay();
  assert.deepEqual(shown(), { theme: 'SYSTEM', languageCode: 'id', textScale: 1 });
  assert.equal(getLanguage(), 'id');
});
