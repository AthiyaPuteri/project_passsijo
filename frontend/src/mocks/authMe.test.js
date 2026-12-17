// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ERROR_CODES } from '../services/appError.js';
import { createAuthApi } from '../services/authApi.js';
import { describeAuthError } from '../services/authErrors.js';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';
import * as auth from './auth/index.js';
import { MOCK_ONLY_SIGN_IN_PHRASE, MOCK_ONLY_VERIFICATION_CODE } from './auth/credentials.js';
import { server } from './server.js';
import { setScenario } from './scenarios.js';

// GET /me with a Bearer token (Batch 8b-4), through MSW, the HTTP client of Batch 4 and the auth service of Batch 8a.
setupMockServer();
const client = createHttpClient({ baseUrl: '/api/v1' });
const api = createAuthApi(client);
const START = '2026-12-14T08:00:00Z';
beforeEach(() => auth.resetAuthMock({ now: START }));

const settle = (promise) => promise.then((r) => r, (e) => e);
const me = (token) => settle(client.get('/me', token === undefined ? undefined : { headers: { Authorization: token } }));
const meWith = (accessToken) => me(`Bearer ${accessToken}`);
const login = (username, extra = {}) => settle(client.post('/auth/login', { username, password: MOCK_ONLY_SIGN_IN_PHRASE, clientType: 'WEB', ...extra }));
const verify = (challengeId) => settle(client.post('/auth/login/verify', { challengeId, code: MOCK_ONLY_VERIFICATION_CODE }));
const refresh = () => settle(client.post('/auth/refresh'));
const logout = (accessToken) => settle(client.post('/auth/logout', undefined, { headers: { Authorization: `Bearer ${accessToken}` } }));

/** Sign in as a user who needs a code, and give back the token after the code. */
async function staffToken(username = 'sinta_ops') {
  const challenge = await login(username);
  return (await verify(challenge.data.challengeId)).data.accessToken;
}

describe('the Authorization header', () => {
  it.each([
    ['no header', undefined],
    ['Basic authentication', 'Basic cmFrYTpwdw=='],
    ['an empty Bearer', 'Bearer '],
    ['a header with only "Bearer"', 'Bearer'],
    ['a lower-case scheme (the backend compares exactly)', 'bearer mock-access.1.1'],
    ['no scheme at all', 'mock-access.1.1'],
    ['an empty header', ''],
  ])('%s: 401 AUTH_REQUIRED', async (_label, header) => {
    const failure = await me(header);
    expect(failure).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
    expect(failure.requestId).toMatch(/^mock-req-/);
  });

  it.each([['mock-access.1.99'], ['eyJhbGciOiJIUzI1NiJ9.e30.signature'], ['x'], ['mock-refresh.1.1']])('a token that was never issued (%s): 401 TOKEN_INVALID', async (token) => {
    expect(await meWith(token)).toMatchObject({ status: 401, code: 'TOKEN_INVALID' });
  });

  it('a refresh token is not an access token', async () => {
    await login('raka_demo');
    expect(await meWith(auth.readRefreshCookie())).toMatchObject({ status: 401, code: 'TOKEN_INVALID' });
  });

  it('the failures are told apart, and the error uses the contract envelope', async () => {
    const codes = [await me(undefined), await meWith('nope')].map((e) => e.code);
    expect(codes).toEqual(['AUTH_REQUIRED', 'TOKEN_INVALID']);
    const response = await fetch('/api/v1/me');
    const body = await response.json();
    expect(response.status).toBe(401);
    expect(body.error).toMatchObject({ code: 'AUTH_REQUIRED', requestId: response.headers.get('x-request-id') });
    expect(Array.isArray(body.error.details)).toBe(true);
  });

  it('a request without a token reads no state and changes none', async () => {
    await me(undefined);
    expect(auth.listSessions()).toEqual([]);
    expect(auth.readRefreshCookie()).toBeNull();
  });
});

describe('the access token and its expiry (mock clock)', () => {
  it('a valid token: 200', async () => {
    const { data } = await login('raka_demo');
    expect((await meWith(data.accessToken)).status).toBe(200);
  });

  it('works to the last millisecond and is TOKEN_EXPIRED at the very end', async () => {
    const { data } = await login('raka_demo');
    auth.authClock.advance(900_000 - 1);
    expect((await meWith(data.accessToken)).status).toBe(200);
    auth.authClock.advance(1);
    expect(await meWith(data.accessToken)).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
  });

  it('an expired token is told apart from an unknown one, and the session is not ended (a refresh helps)', async () => {
    const { data } = await login('raka_demo');
    auth.authClock.advance(900_000);
    expect((await meWith(data.accessToken)).code).toBe('TOKEN_EXPIRED');
    expect((await meWith('mock-access.1.99')).code).toBe('TOKEN_INVALID');
    expect(auth.getSession(1).status).toBe('ACTIVE');
    const renewed = await refresh();
    expect(renewed.status).toBe(200);
    expect((await meWith(renewed.data.accessToken)).status).toBe(200);
  });

  it('TOKEN_EXPIRED is described as "refreshable" by the auth service', async () => {
    const { data } = await login('raka_demo');
    auth.authClock.advance(900_000);
    const failure = await meWith(data.accessToken);
    expect(describeAuthError(failure)).toMatchObject({ kind: 'tokenExpired', endsSession: false });
  });
});

describe('the session behind the token', () => {
  it('a revoked session: 401 SESSION_ENDED (a token that WAS valid is not "unknown")', async () => {
    const { data } = await login('raka_demo');
    auth.revokeSession(1, 'TEST');
    expect(await meWith(data.accessToken)).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
    expect(describeAuthError(await meWith(data.accessToken))).toMatchObject({ kind: 'sessionEnded', endsSession: true });
  });

  it('a session that ran out of time, with an access token that has not: SESSION_ENDED; an older token is TOKEN_EXPIRED (the token is checked first)', async () => {
    const original = (await login('raka_demo')).data.accessToken;
    auth.authClock.advance(7 * 24 * 3600 * 1000 - 1000); // one second before the session ends
    const late = (await refresh()).data.accessToken; // valid for 900 s, which goes past the end of the session
    expect((await meWith(late)).status).toBe(200);
    auth.authClock.advance(1000);
    expect(auth.getSession(1).status).toBe('EXPIRED');
    expect(await meWith(late)).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
    expect((await meWith(original)).code).toBe('TOKEN_EXPIRED');
    expect((await refresh()).code).toBe('SESSION_EXPIRED');
  });

  it('a user who became inactive since: SESSION_ENDED', async () => {
    const { data } = await login('raka_demo');
    const { MOCK_USERS } = await import('./auth/users.js');
    // the fixtures are frozen on purpose; the same case through a suspended user's own session
    expect(Object.isFrozen(MOCK_USERS)).toBe(true);
    auth.createSession({ userId: 7 }); // akun_tersuspensi: a session of a user who is not ACTIVE
    const { token } = auth.issueAccessToken(2);
    expect(await meWith(token)).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
    expect((await meWith(data.accessToken)).status).toBe(200);
  });
});

describe('the profile (schema Profile)', () => {
  it('a customer: exactly the fields of the contract, staffRoles empty', async () => {
    const { data } = await login('raka_demo');
    const answer = await meWith(data.accessToken);
    expect(answer.data).toEqual({ userId: 1, username: 'raka_demo', role: 'CUSTOMER', status: 'ACTIVE', email: 'raka.demo@example.test', emailVerified: true, staffRoles: [] });
    expect(answer.requestId).toMatch(/^mock-req-/);
  });

  it('a staff member: staffRoles as objects { code, expiresAt }', async () => {
    const answer = await meWith(await staffToken('sinta_ops'));
    expect(answer.data).toMatchObject({ userId: 3, username: 'sinta_ops', role: 'STAFF', staffRoles: [{ code: 'SUPPORT', expiresAt: null }] });
  });

  it('a staff member whose role has ended: the role is listed with its end (the guard decides it is not active)', async () => {
    const answer = await meWith(await staffToken('staf_kedaluwarsa'));
    expect(answer.data.staffRoles).toEqual([{ code: 'SUPPORT', expiresAt: '2026-11-01T00:00:00Z' }]);
  });

  it('the e-mail address is confirmed after the right code', async () => {
    const challenge = await login('pengguna_baru');
    const token = (await verify(challenge.data.challengeId)).data.accessToken;
    expect((await meWith(token)).data).toMatchObject({ username: 'pengguna_baru', emailVerified: true });
  });

  it('holds no token, password, code or device information', async () => {
    const { data } = await login('raka_demo');
    const response = await fetch('/api/v1/me', { headers: { Authorization: `Bearer ${data.accessToken}` } });
    const text = await response.text();
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(['email', 'emailVerified', 'role', 'staffRoles', 'status', 'userId', 'username']);
    for (const secret of [data.accessToken, MOCK_ONLY_SIGN_IN_PHRASE, MOCK_ONLY_VERIFICATION_CODE, 'mock-refresh', 'device', 'password']) expect(text).not.toContain(secret);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('is understood by authApi.me() and the Batch 8a normalizer', async () => {
    const { data } = await login('sinta_ops').then(async (c) => verify(c.data.challengeId));
    const profile = await api.me({ headers: { Authorization: `Bearer ${data.accessToken}` } });
    expect(profile).toMatchObject({ username: 'sinta_ops', role: 'STAFF', staffRoles: [{ code: 'SUPPORT', expiresAt: null }] });
  });

  it('authApi.me() reports each failure as the client\'s AppError, described in Indonesian', async () => {
    const failure = await settle(api.me());
    expect(describeAuthError(failure)).toMatchObject({ kind: 'sessionEnded', endsSession: true });
    expect(failure.code).toBe('AUTH_REQUIRED');
  });

  it('the user comes from the SESSION: nothing the caller sends can name another user', async () => {
    const { data } = await login('raka_demo');
    const response = await fetch('/api/v1/me?username=sinta_ops&userId=3', { headers: { Authorization: `Bearer ${data.accessToken}`, 'X-User': 'sinta_ops' } });
    expect((await response.json()).username).toBe('raka_demo');
  });
});

describe('two users at the same time', () => {
  it('each token answers for its own session; sessions never swap', async () => {
    const raka = (await login('raka_demo')).data.accessToken;
    const sinta = await staffToken('sinta_ops');
    const pengguna = await login('pengguna_baru').then((c) => verify(c.data.challengeId)).then((r) => r.data.accessToken);
    expect((await meWith(raka)).data.username).toBe('raka_demo');
    expect((await meWith(sinta)).data.username).toBe('sinta_ops');
    expect((await meWith(pengguna)).data.username).toBe('pengguna_baru');
    expect((await meWith(raka)).data.role).toBe('CUSTOMER');
    expect(auth.listSessions().map((s) => s.userId)).toEqual([1, 3, 2]);
  });

  it('ending one session does not touch the other', async () => {
    const raka = (await login('raka_demo')).data.accessToken;
    const sinta = await staffToken('sinta_ops');
    await logout(raka);
    expect((await meWith(raka)).code).toBe('SESSION_ENDED');
    expect((await meWith(sinta)).status).toBe(200);
  });

  it('a second sign-in of the same user: both tokens work until one session ends', async () => {
    const first = (await login('raka_demo')).data.accessToken;
    const second = (await login('raka_demo')).data.accessToken;
    expect(first).not.toBe(second);
    expect((await meWith(first)).status).toBe(200);
    expect((await meWith(second)).status).toBe(200);
    await logout(first);
    expect((await meWith(first)).code).toBe('SESSION_ENDED');
    expect((await meWith(second)).status).toBe(200);
  });
});

describe('with login, verify, refresh, logout and reuse', () => {
  it('login -> /me', async () => {
    expect((await meWith((await login('raka_demo')).data.accessToken)).data.username).toBe('raka_demo');
  });

  it('login (new device) -> verify -> /me', async () => {
    const challenge = await login('pengguna_baru');
    expect(challenge.status).toBe(202);
    expect(await meWith('anything')).toMatchObject({ code: 'TOKEN_INVALID' }); // a challenge is not a session
    const token = (await verify(challenge.data.challengeId)).data.accessToken;
    expect((await meWith(token)).data).toMatchObject({ username: 'pengguna_baru', role: 'CUSTOMER' });
  });

  it('login -> refresh -> /me: the new token works, and the OLD one keeps working until its own time (as in the backend)', async () => {
    const first = (await login('raka_demo')).data.accessToken;
    const renewed = (await refresh()).data.accessToken;
    expect(renewed).not.toBe(first);
    expect((await meWith(renewed)).status).toBe(200);
    expect((await meWith(first)).status).toBe(200); // the backend does not end an access token because a refresh happened
    auth.authClock.advance(900_000);
    expect((await meWith(first)).code).toBe('TOKEN_EXPIRED');
  });

  it('login -> logout -> /me: SESSION_ENDED, and a refresh no longer works', async () => {
    const token = (await login('raka_demo')).data.accessToken;
    expect((await logout(token)).status).toBe(204);
    expect(await meWith(token)).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
    expect((await refresh()).code).toBe('REFRESH_TOKEN_INVALID'); // the cookie was cleared by the logout
  });

  it('login -> rotate -> reuse of the old refresh token -> /me: the session is revoked, SESSION_ENDED', async () => {
    const token = (await login('raka_demo')).data.accessToken;
    const oldCookie = auth.readRefreshCookie();
    expect((await refresh()).status).toBe(200);
    const renewedToken = auth.listSessions().length === 1 ? (await refresh()).data.accessToken : null;
    auth.setRefreshCookie(oldCookie); // an attacker (or another tab) presents the old refresh token
    expect(await refresh()).toMatchObject({ status: 401, code: 'REFRESH_TOKEN_REUSED' });
    expect(auth.getSession(1)).toMatchObject({ status: 'REVOKED', revokedReason: 'REFRESH_REUSE' });
    expect((await meWith(token)).code).toBe('SESSION_ENDED');
    expect((await meWith(renewedToken)).code).toBe('SESSION_ENDED');
  });

  it('two refreshes at once: one wins, the session is revoked, and no token of it reaches /me', async () => {
    const first = (await login('raka_demo')).data.accessToken;
    const [a, b] = await Promise.all([refresh(), refresh()]);
    const codes = [a, b].map((r) => r.code ?? 'OK').sort();
    expect(codes).toEqual(['OK', 'REFRESH_TOKEN_REUSED']);
    const winner = [a, b].find((r) => r.status === 200);
    expect((await meWith(winner.data.accessToken)).code).toBe('SESSION_ENDED');
    expect((await meWith(first)).code).toBe('SESSION_ENDED');
  });

  it('the session of a user is not touched by another user\'s reuse', async () => {
    const raka = (await login('raka_demo')).data.accessToken;
    const rakaCookie = auth.readRefreshCookie();
    await refresh();
    const sinta = await staffToken('sinta_ops');
    auth.setRefreshCookie(rakaCookie);
    expect((await refresh()).code).toBe('REFRESH_TOKEN_REUSED');
    expect((await meWith(raka)).code).toBe('SESSION_ENDED');
    expect((await meWith(sinta)).status).toBe(200);
  });
});

describe('scenarios', () => {
  it.each([
    [401, 'SESSION_EXPIRED'],
    [403, 'FORBIDDEN'],
    [500, 'INTERNAL_ERROR'],
    [503, 'DATABASE_BUSY'],
  ])('an "auth" error scenario of %i replaces the answer of /me, even with a valid token', async (status, code) => {
    const { data } = await login('raka_demo');
    setScenario({ name: 'error', status, domains: ['auth'] });
    expect(await meWith(data.accessToken)).toMatchObject({ status, code });
  });

  it('a 503 carries Retry-After, and the auth service calls it "unavailable"', async () => {
    const { data } = await login('raka_demo');
    setScenario({ name: 'error', status: 503, domains: ['auth'] });
    expect(describeAuthError(await meWith(data.accessToken))).toMatchObject({ kind: 'unavailable', retryAfterSeconds: 2 });
  });

  it('a scenario for another domain does not touch /me, and /me does not touch another domain', async () => {
    const { data } = await login('raka_demo');
    setScenario({ name: 'error', status: 500, domains: ['orders'] });
    expect((await meWith(data.accessToken)).status).toBe(200);
    setScenario({ name: 'error', status: 500, domains: ['auth'] });
    expect((await settle(client.get('/accounts'))).status ?? 200).toBe(200);
    expect((await settle(client.get('/orders', { query: { accountId: 1 } }))).status).toBe(200);
  });

  it('a global error scenario answers before the token is looked at (the scenario replaces the real answer)', async () => {
    setScenario({ name: 'error', status: 503 });
    expect(await me(undefined)).toMatchObject({ status: 503, code: 'DATABASE_BUSY' });
  });

  it('a network failure is the client\'s NETWORK_ERROR', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.error()));
    expect((await me('Bearer x')).code).toBe(ERROR_CODES.NETWORK_ERROR);
  });

  it('the "slow" scenario delays the answer, then the real check applies', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const { data } = await (async () => {
        vi.useRealTimers();
        const result = await login('raka_demo');
        vi.useFakeTimers({ toFake: ['setTimeout'] });
        return result;
      })();
      setScenario({ name: 'slow', delayMs: 300 });
      let done = false;
      const pending = meWith(data.accessToken).then((r) => {
        done = true;
        return r;
      });
      await vi.advanceTimersByTimeAsync(299);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(10);
      expect((await pending).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Bearer enforcement is only on /me (and logout, as before)', () => {
  it('the business endpoints still answer without a token', async () => {
    for (const [path, query] of [['/accounts'], ['/accounts/1'], ['/instruments'], ['/instruments/1'], ['/instruments/1/quote'], ['/instruments/1/bars'], ['/orders', { accountId: 1 }], ['/orders/1'], ['/accounts/1/positions'], ['/accounts/1/cash'], ['/accounts/1/performance']]) {
      expect((await settle(client.get(path, query ? { query } : undefined))).status, path).toBe(200);
    }
  });

  it('login, verify and refresh need no token; logout needs one', async () => {
    expect((await login('raka_demo')).status).toBe(200);
    expect((await refresh()).status).toBe(200);
    expect((await settle(client.post('/auth/logout'))).code).toBe('AUTH_REQUIRED');
  });

  it('the expired-token check order is the same on /me and on logout', async () => {
    const { data } = await login('raka_demo');
    auth.authClock.advance(900_000);
    expect((await meWith(data.accessToken)).code).toBe('TOKEN_EXPIRED');
    expect((await logout(data.accessToken)).code).toBe('TOKEN_EXPIRED');
  });
});

describe('nothing secret leaks', () => {
  it('no token is logged, stored, or put on window', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
    const { data } = await login('raka_demo');
    await meWith(data.accessToken);
    await me(undefined);
    await meWith('nope');
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(document.cookie).toBe('');
    expect(Object.keys(window).filter((key) => /token|bions|mock/i.test(key))).toEqual([]);
  });
});
