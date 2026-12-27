/** Keluar: HP keluar lebih dulu, sesi server diakhiri sesudahnya, dan kegagalannya diberitahukan. */
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
process.env.EXPO_PUBLIC_API_BASE_URL = 'http://api.test';
const { useAuthStore } = await import('../src/store/useAuthStore.js');
const { request } = await import('../src/services/apiClient.js');
const { store } = await import('./support/stub-secure-store.mjs');

const realFetch = globalThis.fetch;
const TOKEN = 'bions.refreshToken';
const json = (status, body) => new Response(JSON.stringify(body), { status });
const refused = (code) => json(401, { error: { code } });
const ended = () => new Response(null, { status: 204 });
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));
const logout = () => useAuthStore.getState().logout();
let calls;

/** @param {(path: string, token: string|undefined, body: any) => Response|Promise<Response>} handler */
function server(handler) {
  globalThis.fetch = async (url, init) => {
    const path = String(url).replace('http://api.test/api/v1', '');
    const token = init.headers.Authorization?.slice(7);
    calls.push(`${path} ${token ?? '-'}`);
    return handler(path, token, init.body ? JSON.parse(init.body) : null);
  };
}

beforeEach(() => {
  calls = [];
  store.clear();
  useAuthStore.setState({ status: 'signedIn', accessToken: 'at0', refreshToken: 'rt0', user: { userId: 1 }, notice: null });
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test('the phone is signed out before the server answers', async () => {
  let release;
  server(() => new Promise((resolve) => (release = () => resolve(ended()))));
  const done = logout();
  assert.equal(useAuthStore.getState().status, 'signedOut');
  await tick();
  assert.equal(store.has(TOKEN), false);
  release();
  await done;
  assert.deepEqual(calls, ['/auth/logout at0']);
  assert.equal(useAuthStore.getState().notice, null);
});

test('an expired access token is renewed only to end the old session', async () => {
  server((path, token, body) => {
    if (path === '/auth/refresh') {
      assert.equal(body.refreshToken, 'rt0');
      return json(200, { accessToken: 'at1', refreshToken: 'rt1', user: {} });
    }
    return token === 'at1' ? ended() : refused('TOKEN_EXPIRED');
  });
  await logout();
  assert.deepEqual(calls, ['/auth/logout at0', '/auth/refresh -', '/auth/logout at1']);
  const state = useAuthStore.getState();
  assert.deepEqual([state.status, state.accessToken, state.notice], ['signedOut', null, null]);
  assert.equal(store.has(TOKEN), false, 'the renewed token is not kept on the phone');
});

test('logout during a refresh ends the session with the token that refresh returns', async () => {
  let release;
  server((path, token) => {
    if (path === '/x') return refused('TOKEN_EXPIRED');
    if (path === '/auth/refresh') {
      return new Promise((resolve) => {
        release = () => resolve(json(200, { accessToken: 'at1', refreshToken: 'rt1', user: {} }));
      });
    }
    return token === 'at1' ? ended() : refused('TOKEN_EXPIRED');
  });
  const read = request('/x');
  await tick();
  const done = logout();
  assert.equal(useAuthStore.getState().status, 'signedOut');
  await tick();
  release();
  await assert.rejects(read, { code: 'SESSION_EXPIRED' });
  await done;
  assert.equal(calls.at(-1), '/auth/logout at1');
  assert.equal(calls.filter((call) => call.startsWith('/auth/refresh')).length, 1, 'the used token is not sent again');
  const state = useAuthStore.getState();
  assert.deepEqual([state.status, state.accessToken, state.notice], ['signedOut', null, null]);
  assert.equal(store.has(TOKEN), false);
});

test('a session the server already ended needs no warning; anything unconfirmed does', async () => {
  server(() => refused('SESSION_ENDED'));
  await logout();
  assert.equal(useAuthStore.getState().notice, null);
  assert.equal(calls.length, 1);

  const failures = {
    offline: () => {
      throw new TypeError('offline');
    },
    busy: () => json(503, { error: { code: 'SERVICE_UNAVAILABLE' } }),
    'refresh unavailable': (path) =>
      path === '/auth/refresh' ? json(503, { error: { code: 'DATABASE_BUSY' } }) : refused('TOKEN_EXPIRED'),
  };
  for (const [name, handler] of Object.entries(failures)) {
    useAuthStore.setState({ status: 'signedIn', accessToken: 'at0', refreshToken: 'rt0', user: { userId: 1 }, notice: null });
    server(handler);
    await logout();
    assert.equal(useAuthStore.getState().status, 'signedOut', name);
    assert.equal(useAuthStore.getState().notice, 'logoutUnconfirmed', name);
  }
});

test('leaving after a failed restore still ends the saved session', async () => {
  useAuthStore.setState({ status: 'restoreFailed', accessToken: null, user: null });
  server((path) =>
    path === '/auth/refresh' ? json(200, { accessToken: 'at1', refreshToken: 'rt1', user: {} }) : ended(),
  );
  await logout();
  assert.deepEqual(calls, ['/auth/refresh -', '/auth/logout at1']);
  assert.equal(useAuthStore.getState().notice, null);
});

test('a slow answer about the old session does not touch the next person’s session', async () => {
  let fail;
  server((path) => {
    if (path === '/auth/login') return json(200, { accessToken: 'b1', refreshToken: 'rtB', user: { userId: 2 } });
    return new Promise((_, reject) => (fail = () => reject(new TypeError('offline'))));
  });
  const done = logout();
  await tick();
  await useAuthStore.getState().login({ username: 'b', password: 'p' });
  fail();
  await done;
  const state = useAuthStore.getState();
  assert.deepEqual([state.status, state.user.userId, state.notice], ['signedIn', 2, null]);
  assert.equal(store.get(TOKEN), 'rtB');
});
