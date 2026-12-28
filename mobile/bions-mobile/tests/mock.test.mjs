import test from 'node:test';
import assert from 'node:assert/strict';
process.env.EXPO_PUBLIC_API_BASE_URL = 'http://mock';
const { useAuthStore } = await import('../src/store/useAuthStore.js');
const { request } = await import('../src/services/apiClient.js');
const { placeOrder } = await import('../src/services/orderService.js');
const { store } = await import('./support/stub-secure-store.mjs');
const { toBase64Url, createDeviceKey } = await import('../src/utils/deviceKey.js');

let calls = [],
  routes = {};
const reply = (status, body) => new Response(body ? JSON.stringify(body) : null, { status });
globalThis.fetch = async (url, o) => {
  const path = url.replace('http://mock/api/v1', '');
  calls.push(path);
  return routes[path](o);
};
const bearer = (o) => o.headers.Authorization?.slice(7);
const fail = (status, code) => reply(status, { error: { code, message: code, requestId: 'r' } });
let n = 0;
const rotate = () => reply(200, { accessToken: `a${++n}`, refreshToken: `rt${n}`, user: {} });
const signIn = () => {
  calls = [];
  useAuthStore.setState({ status: 'signedIn', accessToken: 'old', refreshToken: 'rt0', user: { username: 'u' } });
};
const base = {
  '/auth/refresh': rotate,
  '/me': () => reply(200, { username: 'u' }),
  '/x': (o) => (bearer(o) === 'old' ? fail(401, 'TOKEN_EXPIRED') : reply(200, { ok: 1 })),
};

test('device key is 43 base64url chars and differs each time', async () => {
  assert.equal(toBase64Url(new Uint8Array(32).fill(255)), Buffer.alloc(32, 255).toString('base64url'));
  const a = await createDeviceKey(),
    b = await createDeviceKey();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, b);
});
test('parallel expired requests share one refresh, then GET /me', async () => {
  signIn();
  routes = { ...base };
  await Promise.all([request('/x'), request('/x'), request('/x')]);
  assert.equal(calls.filter((c) => c === '/auth/refresh').length, 1);
  assert.equal(calls.filter((c) => c === '/me').length, 1);
  assert.equal(store.get('bions.refreshToken'), `rt${n}`);
});
test('other 401 ends session without refresh', async () => {
  signIn();
  routes = { ...base, '/x': () => fail(401, 'TOKEN_INVALID') };
  await assert.rejects(request('/x'));
  assert.ok(!calls.includes('/auth/refresh'));
  assert.equal(useAuthStore.getState().status, 'signedOut');
  assert.equal(store.has('bions.refreshToken'), false);
});
test('reused refresh token ends session', async () => {
  signIn();
  routes = { ...base, '/auth/refresh': () => fail(401, 'REFRESH_TOKEN_REUSED') };
  await assert.rejects(request('/x'));
  assert.equal(useAuthStore.getState().status, 'signedOut');
});
test('restore offline keeps the token', async () => {
  signIn();
  routes = {
    ...base,
    '/auth/refresh': () => {
      throw new TypeError('offline');
    },
  };
  await useAuthStore.getState().restore();
  assert.equal(useAuthStore.getState().status, 'restoreFailed');
  assert.equal(store.get('bions.refreshToken'), 'rt0');
});
test('a phone removed elsewhere opens signed out after a cold start, with nothing kept', async () => {
  signIn();
  useAuthStore.setState({ status: 'checking', user: null, accessToken: null });
  routes = { ...base, '/auth/refresh': () => fail(401, 'SESSION_EXPIRED') };
  await useAuthStore.getState().restore();
  const { status, user, accessToken, refreshToken } = useAuthStore.getState();
  assert.deepEqual([status, user, accessToken, refreshToken], ['signedOut', null, null, null]);
  assert.equal(store.has('bions.refreshToken'), false);
  assert.deepEqual(calls, ['/auth/refresh']);
});
test('a refusal that is not from the BIONS server is an outage: the session stays', async () => {
  signIn();
  routes = { ...base, '/auth/refresh': () => new Response('<html>Forbidden</html>', { status: 403 }) };
  await useAuthStore.getState().restore();
  assert.equal(useAuthStore.getState().status, 'restoreFailed');
  assert.equal(store.get('bions.refreshToken'), 'rt0');
});
test('no redirect is followed, and a file of another type is not used', async () => {
  signIn();
  let redirect;
  const file = (type) => new Response('x', { status: 200, headers: { 'Content-Type': type } });
  routes = { ...base, '/x': (o) => ((redirect = o.redirect), reply(200, { ok: 1 })) };
  await request('/x');
  assert.equal(redirect, 'error', 'the phone itself refuses it, before anything is sent to the other address');
  routes['/file'] = () => file('text/html');
  await assert.rejects(request('/file', { binary: 'application/pdf' }), { code: 'INVALID_RESPONSE' });
  routes['/file'] = () => file('application/pdf');
  assert.equal((await request('/file', { binary: 'application/pdf' })).bytes.length, 1);
});
test('with the BIONS backend, signing in, reading and ordering work without any Firebase address', async () => {
  const api = globalThis.fetch;
  const hosts = new Set();
  globalThis.fetch = async (url, init) => {
    hosts.add(new URL(url).host);
    if (!url.startsWith('http://mock/')) throw new TypeError('blocked');
    return api(url, init);
  };
  try {
    routes = {
      ...base,
      '/auth/login': () => reply(200, { accessToken: 'new', refreshToken: 'rtNew', user: { userId: 1, username: 'b' } }),
      '/orders': () => reply(201, { orderId: 5 }),
    };
    await useAuthStore.getState().login({ username: 'b', password: 'p' });
    assert.equal((await request('/me')).username, 'u');
    assert.equal((await placeOrder({ side: 'BUY' }, 'key')).orderId, 5);
  } finally {
    globalThis.fetch = api;
  }
  assert.deepEqual([...hosts], ['mock']);
});
test('restore with valid token signs in', async () => {
  signIn();
  useAuthStore.setState({ user: null, accessToken: null });
  routes = { ...base };
  await useAuthStore.getState().restore();
  assert.equal(useAuthStore.getState().status, 'signedIn');
  assert.equal(useAuthStore.getState().user.username, 'u');
});
test('logout offline still signs out locally and keeps device key', async () => {
  signIn();
  store.set('bions.deviceKey', 'k');
  routes = {
    ...base,
    '/auth/logout': () => {
      throw new TypeError('offline');
    },
  };
  await useAuthStore.getState().logout();
  assert.equal(useAuthStore.getState().status, 'signedOut');
  assert.equal(store.has('bions.refreshToken'), false);
  assert.equal(store.get('bions.deviceKey'), 'k');
});
test('late 401 from an old session does not end the new session', async () => {
  signIn();
  let release;
  const gate = new Promise((r) => (release = r));
  routes = {
    ...base,
    '/slow': async () => {
      await gate;
      return fail(401, 'TOKEN_INVALID');
    },
  };
  const pending = request('/slow');
  await new Promise((r) => setTimeout(r, 5));
  await useAuthStore.getState().logout();
  routes['/auth/login'] = () => reply(200, { accessToken: 'new', refreshToken: 'rtNew', user: { username: 'b' } });
  globalThis.crypto ??= (await import('node:crypto')).webcrypto;
  await useAuthStore.getState().login({ username: 'b', password: 'p' });
  release();
  await assert.rejects(pending);
  assert.equal(useAuthStore.getState().status, 'signedIn');
  assert.equal(store.get('bions.refreshToken'), 'rtNew');
});
