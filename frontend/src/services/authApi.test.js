// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { setupMockServer } from '../test/mockServer.js';
import { AppError, ERROR_CODES } from './appError.js';
import { createAuthApi } from './authApi.js';
import { getAuthApi } from './authServices.js';
import { describeAuthError } from './authErrors.js';
import { createHttpClient } from './httpClient.js';

// These tests answer the five auth requests by hand (`server.use`) so each test shows the contract it relies on.
// The mock layer's own auth handlers belong to a later batch.
const server = setupMockServer();
const api = createAuthApi(createHttpClient({ baseUrl: '/api/v1' }));

const USER = { userId: 1, username: 'raka_demo', role: 'CUSTOMER', status: 'ACTIVE', email: 'raka.demo@example.test', emailVerified: true };
const TOKENS = { accessToken: 'header.payload.signature', tokenType: 'Bearer', accessTokenExpiresAt: '2026-12-14T08:15:00Z', refreshTokenExpiresAt: '2026-12-21T08:00:00Z', user: USER };
const CHALLENGE = { status: 'CODE_REQUIRED', challengeId: 'Zm9vYmFyLWRldmljZS1rZXktZXhhbXBsZS0xMjM0NTY', purpose: 'NEW_DEVICE_SIGN_IN', method: 'EMAIL', sentTo: 'r*******@example.test', expiresAt: '2026-12-14T08:10:00Z', attemptsLeft: 5 };
const PROFILE = { ...USER, role: 'STAFF', staffRoles: [{ code: 'SUPPORT', expiresAt: null }] };
const errorBody = (code, extra = {}) => ({ error: { code, message: 'English text', details: [], requestId: 'req-1', ...extra } });

/** Record the request that arrives, then answer. */
function answer(method, path, respond) {
  const seen = [];
  server.use(
    http[method](`*/api/v1${path}`, async ({ request }) => {
      seen.push({ url: request.url, headers: Object.fromEntries(request.headers), text: await request.clone().text(), credentials: request.credentials });
      return respond({ request, count: seen.length });
    }),
  );
  return seen;
}

describe('login', () => {
  it('sends exactly { username, password, clientType: "WEB" }: no device key, nothing in the URL', async () => {
    const seen = answer('post', '/auth/login', () => HttpResponse.json(TOKENS));
    await api.login({ username: 'raka_demo', password: 'a long secret password' });
    expect(JSON.parse(seen[0].text)).toEqual({ username: 'raka_demo', password: 'a long secret password', clientType: 'WEB' });
    expect(seen[0].url).toMatch(/\/api\/v1\/auth\/login$/);
    expect(seen[0].url).not.toMatch(/password|raka_demo|secret/);
    expect(seen[0].headers['content-type']).toMatch(/application\/json/);
    expect(seen[0].headers.authorization).toBeUndefined();
  });

  it('200: a trusted device is signed in at once, with a checked session', async () => {
    answer('post', '/auth/login', () => HttpResponse.json(TOKENS));
    const result = await api.login({ username: 'raka_demo', password: 'pw' });
    expect(result).toEqual({
      kind: 'signedIn',
      session: { accessToken: 'header.payload.signature', accessTokenExpiresAt: '2026-12-14T08:15:00Z', sessionExpiresAt: '2026-12-21T08:00:00Z', user: { ...USER, staffRoles: null } },
    });
  });

  it('202: a code was e-mailed, so the answer is a challenge, not a session', async () => {
    answer('post', '/auth/login', () => HttpResponse.json(CHALLENGE, { status: 202 }));
    const result = await api.login({ username: 'raka_demo', password: 'pw' });
    expect(result.kind).toBe('verificationRequired');
    expect(result.challenge).toEqual({ challengeId: CHALLENGE.challengeId, purpose: 'NEW_DEVICE_SIGN_IN', method: 'EMAIL', sentTo: 'r*******@example.test', expiresAt: '2026-12-14T08:10:00Z', attemptsLeft: 5 });
    expect(result).not.toHaveProperty('session');
  });

  it('a browser never keeps the refresh token that a mobile answer would carry', async () => {
    answer('post', '/auth/login', () => HttpResponse.json({ ...TOKENS, refreshToken: 'must-not-be-kept-by-a-browser' }));
    const result = await api.login({ username: 'raka_demo', password: 'pw' });
    expect(JSON.stringify(result)).not.toMatch(/must-not-be-kept/);
  });

  it('401 INVALID_CREDENTIALS is the client\'s AppError, described in Indonesian', async () => {
    answer('post', '/auth/login', () => HttpResponse.json(errorBody('INVALID_CREDENTIALS'), { status: 401 }));
    const failure = await api.login({ username: 'raka_demo', password: 'wrong' }).catch((e) => e);
    expect(failure).toBeInstanceOf(AppError);
    expect(failure).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS', requestId: expect.any(String) });
    expect(describeAuthError(failure).message).toBe('Nama pengguna atau sandi tidak cocok.');
  });

  it('429 carries Retry-After', async () => {
    answer('post', '/auth/login', () => HttpResponse.json(errorBody('TOO_MANY_REQUESTS'), { status: 429, headers: { 'Retry-After': '900' } }));
    const failure = await api.login({ username: 'raka_demo', password: 'pw' }).catch((e) => e);
    expect(describeAuthError(failure)).toMatchObject({ kind: 'tooManyRequests', retryAfterSeconds: 900 });
  });

  it('does not retry by itself: a 503 is one request', async () => {
    const seen = answer('post', '/auth/login', () => HttpResponse.json(errorBody('CODE_NOT_SENT'), { status: 503 }));
    const failure = await api.login({ username: 'raka_demo', password: 'pw' }).catch((e) => e);
    expect(seen).toHaveLength(1);
    expect(describeAuthError(failure)).toMatchObject({ kind: 'codeNotSent', restartLogin: true });
  });

  it('an answer that is not what the contract describes is INVALID_RESPONSE, never half-used', async () => {
    for (const body of [{ ...TOKENS, user: undefined }, { accessToken: 'x' }, { hello: 'world' }, { ...TOKENS, user: { ...USER, role: 'GOD' } }, { ...CHALLENGE, challengeId: 'short' }]) {
      server.resetHandlers();
      answer('post', '/auth/login', () => HttpResponse.json(body));
      const failure = await api.login({ username: 'raka_demo', password: 'pw' }).catch((e) => e);
      expect(failure, JSON.stringify(body)).toMatchObject({ name: 'AppError', code: ERROR_CODES.INVALID_RESPONSE });
    }
  });

  it('an unexpected success status is INVALID_RESPONSE too', async () => {
    answer('post', '/auth/login', () => HttpResponse.json(TOKENS, { status: 201 }));
    expect((await api.login({ username: 'raka_demo', password: 'pw' }).catch((e) => e)).code).toBe(ERROR_CODES.INVALID_RESPONSE);
  });

  it.each([
    [{}],
    [{ username: '', password: 'pw' }],
    [{ username: 'raka_demo', password: '' }],
    [{ username: 42, password: 'pw' }],
    [{ username: 'raka_demo', password: ['pw'] }],
    [{ username: 'x'.repeat(201), password: 'pw' }],
    [{ username: 'raka_demo', password: 'x'.repeat(201) }],
  ])('refuses %j before any request is made', async (input) => {
    const seen = answer('post', '/auth/login', () => HttpResponse.json(TOKENS));
    const failure = await api.login(input).catch((e) => e);
    expect(failure).toMatchObject({ name: 'AppError', code: ERROR_CODES.INVALID_REQUEST });
    expect(seen).toHaveLength(0);
  });

  it('a network failure is the client\'s NETWORK_ERROR', async () => {
    server.use(http.post('*/api/v1/auth/login', () => HttpResponse.error()));
    const failure = await api.login({ username: 'raka_demo', password: 'pw' }).catch((e) => e);
    expect(describeAuthError(failure).kind).toMatch(/network|uncertain/);
  });

  it('can be cancelled', async () => {
    answer('post', '/auth/login', async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return HttpResponse.json(TOKENS);
    });
    const controller = new AbortController();
    const pending = api.login({ username: 'raka_demo', password: 'pw', signal: controller.signal }).catch((e) => e);
    controller.abort();
    expect(describeAuthError(await pending).kind).toBe('aborted');
  });
});

describe('verifyCode', () => {
  const input = { challengeId: CHALLENGE.challengeId, code: '004211' };

  it('sends exactly { challengeId, code } and returns a checked session', async () => {
    const seen = answer('post', '/auth/login/verify', () => HttpResponse.json(TOKENS));
    const session = await api.verifyCode(input);
    expect(JSON.parse(seen[0].text)).toEqual({ challengeId: CHALLENGE.challengeId, code: '004211' });
    expect(seen[0].url).not.toMatch(/004211|challenge/i);
    expect(session).toMatchObject({ accessToken: 'header.payload.signature', sessionExpiresAt: '2026-12-21T08:00:00Z' });
  });

  it('keeps leading zeros: the code is text, never a number', async () => {
    const seen = answer('post', '/auth/login/verify', () => HttpResponse.json(TOKENS));
    await api.verifyCode({ ...input, code: '000123' });
    expect(JSON.parse(seen[0].text).code).toBe('000123');
  });

  it('requires a user even when verification returns valid token fields', async () => {
    answer('post', '/auth/login/verify', () => HttpResponse.json({ ...TOKENS, user: undefined }));
    await expect(api.verifyCode(input)).rejects.toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
  });

  it('401 CODE_INVALID tells how many attempts are left', async () => {
    answer('post', '/auth/login/verify', () => HttpResponse.json(errorBody('CODE_INVALID', { details: { attemptsLeft: 3 } }), { status: 401 }));
    const failure = await api.verifyCode(input).catch((e) => e);
    expect(describeAuthError(failure)).toMatchObject({ kind: 'codeInvalid', attemptsLeft: 3, restartLogin: false });
  });

  it('the failures that end the challenge say so', async () => {
    for (const code of ['TOO_MANY_ATTEMPTS', 'CODE_EXPIRED', 'CODE_CHALLENGE_ENDED', 'CODE_CHALLENGE_INVALID']) {
      server.resetHandlers();
      answer('post', '/auth/login/verify', () => HttpResponse.json(errorBody(code), { status: 401 }));
      const failure = await api.verifyCode(input).catch((e) => e);
      expect(describeAuthError(failure).restartLogin, code).toBe(true);
    }
  });

  it.each([
    [{ challengeId: 'short', code: '123456' }],
    [{ challengeId: CHALLENGE.challengeId, code: '12345' }],
    [{ challengeId: CHALLENGE.challengeId, code: '1234567' }],
    [{ challengeId: CHALLENGE.challengeId, code: '12a456' }],
    [{ challengeId: CHALLENGE.challengeId, code: 123456 }],
    [{ challengeId: CHALLENGE.challengeId }],
    [{}],
  ])('refuses %j before any request is made', async (bad) => {
    const seen = answer('post', '/auth/login/verify', () => HttpResponse.json(TOKENS));
    expect((await api.verifyCode(bad).catch((e) => e)).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(seen).toHaveLength(0);
  });
});

describe('refresh', () => {
  it('sends no body at all (the browser sends its HttpOnly cookie) and returns a checked session', async () => {
    const seen = answer('post', '/auth/refresh', () => HttpResponse.json({ ...TOKENS, user: undefined }));
    const session = await api.refresh();
    expect(seen[0].text).toBe('');
    expect(seen[0].headers['content-type']).toBeUndefined();
    expect(seen[0].headers.authorization).toBeUndefined();
    expect(session.accessToken).toBe('header.payload.signature');
  });

  it.each([{ accessToken: '' }, { tokenType: 'Basic' }, { accessTokenExpiresAt: null }, { refreshTokenExpiresAt: 'invalid' }])('rejects malformed refresh fields %j', async (fields) => {
    answer('post', '/auth/refresh', () => HttpResponse.json({ ...TOKENS, user: undefined, ...fields }));
    await expect(api.refresh()).rejects.toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
  });

  it.each(['REFRESH_TOKEN_INVALID', 'REFRESH_TOKEN_REUSED', 'SESSION_EXPIRED'])('401 %s ends the session', async (code) => {
    answer('post', '/auth/refresh', () => HttpResponse.json(errorBody(code), { status: 401 }));
    const failure = await api.refresh().catch((e) => e);
    expect(describeAuthError(failure).endsSession).toBe(true);
  });

  it('403 ORIGIN_NOT_ALLOWED is told apart from an ended session', async () => {
    answer('post', '/auth/refresh', () => HttpResponse.json(errorBody('ORIGIN_NOT_ALLOWED'), { status: 403 }));
    const info = describeAuthError(await api.refresh().catch((e) => e));
    expect(info).toMatchObject({ kind: 'originNotAllowed', endsSession: false });
  });

  it('does not retry by itself, and a 503 is not "session ended"', async () => {
    const seen = answer('post', '/auth/refresh', () => HttpResponse.json(errorBody('DATABASE_BUSY'), { status: 503, headers: { 'Retry-After': '2' } }));
    const info = describeAuthError(await api.refresh().catch((e) => e));
    expect(seen).toHaveLength(1);
    expect(info).toMatchObject({ kind: 'unavailable', endsSession: false, retryAfterSeconds: 2 });
  });
});

describe('logout and me: the Bearer token comes from the caller (the transport adds it later)', () => {
  it('logout posts with the given headers and returns { ok: true } for 204', async () => {
    const seen = answer('post', '/auth/logout', () => new HttpResponse(null, { status: 204 }));
    expect(await api.logout({ headers: { Authorization: 'Bearer abc' } })).toEqual({ ok: true });
    expect(seen[0].headers.authorization).toBe('Bearer abc');
    expect(seen[0].text).toBe('');
  });

  it('logout without a token sends none (the service never invents one)', async () => {
    const seen = answer('post', '/auth/logout', () => HttpResponse.json(errorBody('AUTH_REQUIRED'), { status: 401 }));
    const failure = await api.logout().catch((e) => e);
    expect(seen[0].headers.authorization).toBeUndefined();
    expect(describeAuthError(failure).endsSession).toBe(true);
  });

  it('logout 401 TOKEN_EXPIRED is the case where the caller must refresh first', async () => {
    answer('post', '/auth/logout', () => HttpResponse.json(errorBody('TOKEN_EXPIRED'), { status: 401 }));
    expect(describeAuthError(await api.logout({ headers: { Authorization: 'Bearer old' } }).catch((e) => e)).kind).toBe('tokenExpired');
  });

  it('me returns a checked Profile with staff roles as objects', async () => {
    const seen = answer('get', '/me', () => HttpResponse.json(PROFILE));
    const profile = await api.me({ headers: { Authorization: 'Bearer abc' } });
    expect(seen[0].headers.authorization).toBe('Bearer abc');
    expect(profile).toEqual(PROFILE);
  });

  it.each([
    ['staff roles as plain strings', { ...PROFILE, staffRoles: ['SUPPORT'] }],
    ['no staff roles field', { ...USER }],
    ['an unknown role', { ...PROFILE, role: 'GOD' }],
    ['a role end time that is not UTC', { ...PROFILE, staffRoles: [{ code: 'SUPPORT', expiresAt: 'soon' }] }],
  ])('me with %s is INVALID_RESPONSE', async (_label, body) => {
    answer('get', '/me', () => HttpResponse.json(body));
    expect((await api.me().catch((e) => e)).code).toBe(ERROR_CODES.INVALID_RESPONSE);
  });

  it('me 401 TOKEN_EXPIRED is "refreshable"', async () => {
    answer('get', '/me', () => HttpResponse.json(errorBody('TOKEN_EXPIRED'), { status: 401 }));
    expect(describeAuthError(await api.me().catch((e) => e)).kind).toBe('tokenExpired');
  });
});

describe('the service itself', () => {
  it('needs an HTTP client', () => {
    for (const bad of [undefined, null, {}, { get() {} }, 'client']) expect(() => createAuthApi(bad)).toThrow(TypeError);
  });

  it('offers the five operations of the contract and nothing else', () => {
    expect(Object.keys(api).sort()).toEqual(['login', 'logout', 'me', 'refresh', 'verifyCode']);
  });

  it('getAuthApi builds the app\'s service from the configuration, once, on first use', () => {
    vi.stubEnv('VITE_API_MODE', 'mock');
    const first = getAuthApi();
    expect(Object.keys(first).sort()).toEqual(['login', 'me', 'signOut', 'verifyCode']);
    expect(getAuthApi()).toBe(first);
    vi.unstubAllEnvs();
  });
});
