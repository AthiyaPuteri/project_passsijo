// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from '../services/appError.js';
import { createAuthApi } from '../services/authApi.js';
import { describeAuthError } from '../services/authErrors.js';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';
import * as auth from './auth/index.js';
import { MOCK_ONLY_SIGN_IN_PHRASE } from './auth/credentials.js';
import { setScenario } from './scenarios.js';

setupMockServer();
const client = createHttpClient({ baseUrl: '/api/v1' });
const api = createAuthApi(client);
const START = '2026-12-14T08:00:00Z';
beforeEach(() => auth.resetAuthMock({ now: START }));

const settle = (promise) => promise.then((r) => r, (e) => e);
const login = (username = 'raka_demo') => settle(client.post('/auth/login', { username, password: MOCK_ONLY_SIGN_IN_PHRASE }));
const refresh = () => settle(client.post('/auth/refresh'));
const logout = (token) => settle(client.post('/auth/logout', undefined, token === undefined ? {} : { headers: { Authorization: `Bearer ${token}` } }));
const rawPost = (path, init = {}) => fetch(`/api/v1${path}`, { method: 'POST', ...init });

/** Sign in as raka_demo and give back the access token and the first refresh token (from the in-memory jar). */
async function signedIn() {
  const answer = await login();
  expect(answer.status).toBe(200);
  return { access: answer.data.accessToken, refreshToken: auth.readRefreshCookie(), data: answer.data };
}

describe('POST /auth/password', () => {
  const NEW = 'Sandi-baru-uji-34';
  const change = (token, body) => settle(client.post('/auth/password', body, token === undefined ? {} : { headers: { Authorization: `Bearer ${token}` } }));
  const loginWith = (password) => settle(client.post('/auth/login', { username: 'raka_demo', password }));

  it('204 without a body: this session goes on, every other one of the user ends, and only the new password signs in', async () => {
    const other = await signedIn();
    const mine = await signedIn();
    const sari = auth.issueAccessToken(auth.createSession({ userId: 2 }).sessionId).token;
    const answer = await change(mine.access, { currentPassword: MOCK_ONLY_SIGN_IN_PHRASE, newPassword: NEW });
    expect(answer).toMatchObject({ status: 204, data: null });
    expect((await refresh()).status).toBe(200);
    expect(await logout(other.access)).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
    expect((await logout(sari)).status).toBe(204);
    expect(await loginWith(MOCK_ONLY_SIGN_IN_PHRASE)).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    expect((await loginWith(NEW)).status).toBe(200);
  });

  it('refuses in the words of the contract, and then nothing changed', async () => {
    const { access } = await signedIn();
    const refused = async (currentPassword, newPassword) => {
      const { status, code, details } = await change(access, { currentPassword, newPassword });
      return [status, code, details?.fieldErrors?.[0]?.issue];
    };
    expect(await refused('salah', NEW)).toEqual([403, 'CURRENT_PASSWORD_WRONG', undefined]);
    expect(await refused(MOCK_ONLY_SIGN_IN_PHRASE, 'pendek')).toEqual([400, 'VALIDATION_FAILED', 'TOO_SHORT']);
    expect(await refused(MOCK_ONLY_SIGN_IN_PHRASE, 'é'.repeat(40))).toEqual([400, 'VALIDATION_FAILED', 'TOO_LONG']);
    expect(await refused(MOCK_ONLY_SIGN_IN_PHRASE, MOCK_ONLY_SIGN_IN_PHRASE)).toEqual([400, 'VALIDATION_FAILED', 'SAME_AS_CURRENT']);
    expect(await change(access, { currentPassword: MOCK_ONLY_SIGN_IN_PHRASE, newPassword: NEW, userId: 1 })).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    expect(await change(undefined, { currentPassword: MOCK_ONLY_SIGN_IN_PHRASE, newPassword: NEW })).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
    expect((await loginWith(MOCK_ONLY_SIGN_IN_PHRASE)).status).toBe(200);
  });
});

describe('POST /auth/refresh: 200', () => {
  it('answers a TokenResponse of the contract and nothing else, with no refresh token in the body', async () => {
    await signedIn();
    const answer = await refresh();
    expect(answer.status).toBe(200);
    expect(Object.keys(answer.data).sort()).toEqual(['accessToken', 'accessTokenExpiresAt', 'refreshTokenExpiresAt', 'tokenType']);
    expect(answer.data).toMatchObject({ tokenType: 'Bearer' });
    expect(JSON.stringify(answer.data)).not.toMatch(/refreshToken"|mock-refresh/);
  });

  it('sends no body and no Set-Cookie, is not cached, and leaves document.cookie empty', async () => {
    await signedIn();
    const response = await rawPost('/auth/refresh');
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).not.toMatch(/mock-refresh/);
    expect(document.cookie).toBe('');
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('rotates: the old token becomes ROTATED, the new one is ACTIVE, and the jar holds the new one', async () => {
    const { refreshToken: first } = await signedIn();
    await refresh();
    const second = auth.readRefreshCookie();
    expect(second).not.toBe(first);
    expect(auth.lookupRefreshToken(first).status).toBe('ROTATED');
    expect(auth.lookupRefreshToken(second)).toMatchObject({ status: 'ACTIVE', parentToken: first });
  });

  it('a new access token each time; the old one is not extended', async () => {
    const { access: first } = await signedIn();
    auth.authClock.set(Date.parse(START)); // freeze
    auth.authClock.advance(600_000);
    const answer = await refresh();
    expect(answer.data.accessToken).not.toBe(first);
    expect(answer.data.accessTokenExpiresAt).toBe('2026-12-14T08:25:00Z');
    expect(auth.lookupAccessToken(first).record.expiresAt).toBe('2026-12-14T08:15:00Z');
  });

  it('never extends the absolute end of the session', async () => {
    auth.authClock.set(START);
    const { data } = await signedIn();
    auth.authClock.advance(3 * 24 * 3600 * 1000);
    const answer = await refresh();
    expect(answer.data.refreshTokenExpiresAt).toBe(data.refreshTokenExpiresAt);
    expect(auth.getSession(1).expiresAt).toBe('2026-12-21T08:00:00Z');
    expect(auth.lookupRefreshToken(auth.readRefreshCookie()).expiresAt).toBe('2026-12-21T08:00:00Z');
  });

  it('a chain of refreshes keeps exactly one ACTIVE token', async () => {
    const { refreshToken } = await signedIn();
    const seen = [refreshToken];
    for (let i = 0; i < 4; i += 1) {
      expect((await refresh()).status).toBe(200);
      seen.push(auth.readRefreshCookie());
    }
    expect(seen.map((t) => auth.lookupRefreshToken(t).status)).toEqual(['ROTATED', 'ROTATED', 'ROTATED', 'ROTATED', 'ACTIVE']);
  });

  it('staff refresh after verification also omits user', async () => {
    const { data: challenge } = await login('sinta_ops');
    await client.post('/auth/login/verify', { challengeId: challenge.challengeId, code: '424242' });
    const answer = await refresh();
    expect(answer.data).not.toHaveProperty('user');
  });

  it('is understood by the auth service and its normalizer (Batch 8a)', async () => {
    await signedIn();
    const session = await api.refresh();
    expect(session).toMatchObject({ sessionExpiresAt: auth.getSession(1).expiresAt });
    expect(Object.keys(session).sort()).toEqual(['accessToken', 'accessTokenExpiresAt', 'sessionExpiresAt']);
  });
});

describe('POST /auth/refresh: errors', () => {
  it('no cookie: 401 REFRESH_TOKEN_INVALID', async () => {
    expect(await refresh()).toMatchObject({ status: 401, code: 'REFRESH_TOKEN_INVALID' });
  });

  it('an unknown token: 401 REFRESH_TOKEN_INVALID, and the cookie is cleared', async () => {
    await signedIn();
    auth.setRefreshCookie('mock-refresh.9.9');
    expect(await refresh()).toMatchObject({ status: 401, code: 'REFRESH_TOKEN_INVALID' });
    expect(auth.readRefreshCookie()).toBeNull();
    expect(auth.getSession(1).status).toBe('ACTIVE'); // an unknown token touches no session
  });

  it('an old token used again: 401 REFRESH_TOKEN_REUSED, the whole session is revoked and the jar is cleared', async () => {
    const { refreshToken: old } = await signedIn();
    await refresh();
    const newest = auth.readRefreshCookie();
    auth.setRefreshCookie(old); // another tab, or a thief, sends the old copy
    const failure = await refresh();
    expect(failure).toMatchObject({ status: 401, code: 'REFRESH_TOKEN_REUSED' });
    expect(describeAuthError(failure)).toMatchObject({ kind: 'sessionReused', endsSession: true });
    expect(auth.getSession(1)).toMatchObject({ status: 'REVOKED', revokedReason: 'REFRESH_REUSE' });
    expect(auth.lookupRefreshToken(newest).status).toBe('REVOKED');
    expect(auth.readRefreshCookie()).toBeNull();
  });

  it('after reuse even the newest token is dead, and so is the session\'s access token', async () => {
    const { access, refreshToken: old } = await signedIn();
    const newest = (await refresh(), auth.readRefreshCookie());
    auth.setRefreshCookie(old);
    await refresh();
    auth.setRefreshCookie(newest);
    expect((await refresh()).code).toBe('REFRESH_TOKEN_REUSED');
    expect(auth.isSessionUsable(auth.lookupAccessToken(access).record.sessionId)).toBe(false);
  });

  it('a session whose end has passed: 401 SESSION_EXPIRED, the session is EXPIRED, the jar is cleared', async () => {
    auth.authClock.set(START);
    await signedIn();
    auth.authClock.advance(7 * 24 * 3600 * 1000);
    const failure = await refresh();
    expect(failure).toMatchObject({ status: 401, code: 'SESSION_EXPIRED' });
    expect(describeAuthError(failure).endsSession).toBe(true);
    expect(auth.getSession(1).status).toBe('EXPIRED');
    expect(auth.readRefreshCookie()).toBeNull();
  });

  it('one second before the end it still works', async () => {
    auth.authClock.set(START);
    await signedIn();
    auth.authClock.advance(7 * 24 * 3600 * 1000 - 1000);
    expect((await refresh()).status).toBe(200);
  });

  it('a user who is no longer active: 401 SESSION_EXPIRED', async () => {
    const session = auth.createSession({ userId: 7 }); // akun_tersuspensi
    auth.setRefreshCookie(auth.issueRefreshToken(session.sessionId));
    expect(await refresh()).toMatchObject({ status: 401, code: 'SESSION_EXPIRED' });
  });

  it('after logout the old cookie value is a revoked token: the backend calls that REUSED', async () => {
    const { access, refreshToken } = await signedIn();
    await logout(access);
    auth.setRefreshCookie(refreshToken); // the browser cleared it; this plays a copy kept elsewhere
    expect((await refresh()).code).toBe('REFRESH_TOKEN_REUSED');
  });

  it('a refresh that fails never leaves a new token behind', async () => {
    await signedIn();
    auth.setRefreshCookie('mock-refresh.9.9');
    await refresh();
    expect(auth.lookupRefreshToken('mock-refresh.1.2')).toBeNull();
  });

  it.each([
    [{ refreshToken: 'x'.repeat(30) }, 'refreshToken:UNSUPPORTED_BY_MOCK'],
    [{ other: 1 }, 'null:UNKNOWN_FIELD:other'],
  ])('a body %j is refused with 400 and does not touch the cookie', async (body, expected) => {
    const { refreshToken } = await signedIn();
    const failure = await settle(client.post('/auth/refresh', body));
    expect(failure).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    expect(failure.details.fieldErrors.map((f) => `${f.field}:${f.issue}`)).toEqual([expected]);
    expect(auth.readRefreshCookie()).toBe(refreshToken);
  });

  it('the error envelope is the contract\'s, and nothing secret is in it', async () => {
    await signedIn();
    auth.setRefreshCookie('mock-refresh.9.9');
    const response = await rawPost('/auth/refresh');
    const body = await response.json();
    expect(body.error).toMatchObject({ code: 'REFRESH_TOKEN_INVALID', requestId: response.headers.get('x-request-id') });
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(JSON.stringify(body)).not.toMatch(/mock-refresh|mock-access/);
  });
});

async function refreshWithSameCookie(count) {
  const allInHandler = Promise.withResolvers();
  const originalText = Request.prototype.text;
  let arrived = 0;

  // The mock handler captures the jar before reading the request body. Wait here until
  // every request has captured it, then let the real rotation and cookie clearing run.
  const readBody = vi.spyOn(Request.prototype, 'text').mockImplementation(async function () {
    if (this.method === 'POST' && new URL(this.url).pathname === '/api/v1/auth/refresh') {
      arrived += 1;
      if (arrived === count) allInHandler.resolve();
      await allInHandler.promise;
    }
    return originalText.call(this);
  });

  try {
    return await Promise.all(Array.from({ length: count }, () => refresh()));
  } finally {
    readBody.mockRestore();
  }
}

describe('concurrent refresh: requests with the same cookie', () => {
  it('exactly one succeeds, the other is REFRESH_TOKEN_REUSED, and the session ends up revoked', async () => {
    const { refreshToken: first } = await signedIn();
    const [a, b] = await refreshWithSameCookie(2);
    const outcomes = [a, b];
    const ok = outcomes.filter((o) => !(o instanceof AppError));
    const failed = outcomes.filter((o) => o instanceof AppError);
    expect(ok).toHaveLength(1);
    expect(ok[0].status).toBe(200);
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ status: 401, code: 'REFRESH_TOKEN_REUSED' });
    expect(auth.getSession(1)).toMatchObject({ status: 'REVOKED', revokedReason: 'REFRESH_REUSE' });
    expect(auth.lookupRefreshToken(first).status).toBe('ROTATED');
  });

  it('leaves a consistent state: no ACTIVE refresh token, an empty jar, and the access token of the session unusable', async () => {
    const { access } = await signedIn();
    const outcomes = await refreshWithSameCookie(2);
    const newAccess = outcomes.find((o) => !(o instanceof AppError)).data.accessToken;
    expect(auth.readRefreshCookie()).toBeNull();
    for (const n of [1, 2, 3]) expect(auth.lookupRefreshToken(`mock-refresh.1.${n}`)?.status ?? 'REVOKED').not.toBe('ACTIVE');
    for (const token of [access, newAccess]) expect(auth.isSessionUsable(auth.lookupAccessToken(token).record.sessionId)).toBe(false);
    expect((await refresh()).code).toBe('REFRESH_TOKEN_INVALID'); // the jar is empty: nothing can continue this session
  });

  it('holds for five requests at once: one wins, four are REUSED', async () => {
    await signedIn();
    const outcomes = await refreshWithSameCookie(5);
    expect(outcomes.filter((o) => !(o instanceof AppError))).toHaveLength(1);
    expect(outcomes.filter((o) => o instanceof AppError).map((o) => o.code)).toEqual(Array(4).fill('REFRESH_TOKEN_REUSED'));
    expect(auth.getSession(1).status).toBe('REVOKED');
  });

  it('a second user\'s session is not touched by someone else\'s reuse', async () => {
    await signedIn();
    const other = auth.createSession({ userId: 3, mfaVerified: true });
    const otherToken = auth.issueRefreshToken(other.sessionId);
    await refreshWithSameCookie(2);
    expect(auth.getSession(other.sessionId).status).toBe('ACTIVE');
    expect(auth.lookupRefreshToken(otherToken).status).toBe('ACTIVE');
  });

  it('the requests are really in flight together: both reach the handler before either answer leaves it', async () => {
    const { server } = await import('./server.js');
    await signedIn();
    const events = [];
    const onStart = ({ request }) => new URL(request.url).pathname.endsWith('/auth/refresh') && events.push('start');
    const onAnswer = ({ request }) => new URL(request.url).pathname.endsWith('/auth/refresh') && events.push('answer');
    server.events.on('request:start', onStart);
    server.events.on('response:mocked', onAnswer);
    await refreshWithSameCookie(2);
    server.events.removeListener('request:start', onStart);
    server.events.removeListener('response:mocked', onAnswer);
    expect(events.slice(0, 2)).toEqual(['start', 'start']);
    expect(events.filter((e) => e === 'answer')).toHaveLength(2);
  });

  it('the invariant, whatever the order: at the end exactly one rotation happened, the session is revoked, and nothing can continue it', async () => {
    const { refreshToken: first } = await signedIn();
    const outcomes = await Promise.all([refresh(), refresh(), refresh()]);
    const rotations = [1, 2, 3, 4].map((n) => auth.lookupRefreshToken(`mock-refresh.1.${n}`)).filter((t) => t?.status === 'ROTATED' || t?.parentToken === first);
    expect(outcomes.filter((o) => !(o instanceof AppError))).toHaveLength(1); // one winner
    expect(auth.lookupRefreshToken(first).status).toBe('ROTATED'); // the shared cookie was used once
    expect(rotations.length).toBeGreaterThanOrEqual(1);
    expect(auth.lookupRefreshToken('mock-refresh.1.2')?.status).toBe('REVOKED'); // the winner's new token was revoked by the reuse
    expect(auth.listSessions().every((x) => x.status === 'REVOKED')).toBe(true);
    for (const n of [1, 2, 3]) expect(auth.lookupRefreshToken(`mock-refresh.1.${n}`)?.status).not.toBe('ACTIVE');
    expect(auth.readRefreshCookie()).toBeNull();
  });

  it('is not an artefact of calling in sequence: sequential refreshes both succeed', async () => {
    await signedIn();
    expect((await refresh()).status).toBe(200);
    expect((await refresh()).status).toBe(200);
  });
});

describe('POST /auth/logout', () => {
  it('204 with no body, no Set-Cookie, and the session is revoked with its refresh tokens', async () => {
    const { access, refreshToken } = await signedIn();
    const response = await rawPost('/auth/logout', { headers: { Authorization: `Bearer ${access}` } });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    expect(response.headers.get('content-type')).toBeNull();
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(response.headers.get('x-request-id')).toMatch(/^mock-req-/);
    expect(auth.getSession(1)).toMatchObject({ status: 'REVOKED', revokedReason: 'LOGOUT' });
    expect(auth.lookupRefreshToken(refreshToken).status).toBe('REVOKED');
  });

  it('through the client it is data null, status 204', async () => {
    const { access } = await signedIn();
    const answer = await logout(access);
    expect(answer).toMatchObject({ status: 204, data: null });
  });

  it('the jar of this session is cleared, and the cookie can not refresh any more', async () => {
    const { access } = await signedIn();
    await logout(access);
    expect(auth.readRefreshCookie()).toBeNull();
    expect((await refresh()).code).toBe('REFRESH_TOKEN_INVALID');
  });

  it('the access token of the revoked session is refused from then on: SESSION_ENDED', async () => {
    const { access } = await signedIn();
    await logout(access);
    expect(await logout(access)).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
  });

  it('repeating logout is safe, as in the backend: the session stays revoked and nothing breaks', async () => {
    const { access } = await signedIn();
    await logout(access);
    await logout(access);
    expect(auth.getSession(1).status).toBe('REVOKED');
    expect(auth.listSessions()).toHaveLength(1);
  });

  it('only the session of the token is ended', async () => {
    const { access } = await signedIn();
    const other = auth.createSession({ userId: 3, mfaVerified: true });
    const otherRefresh = auth.issueRefreshToken(other.sessionId);
    await logout(access);
    expect(auth.getSession(other.sessionId).status).toBe('ACTIVE');
    expect(auth.lookupRefreshToken(otherRefresh).status).toBe('ACTIVE');
  });

  it('204 clears the jar even when it holds another session\'s cookie', async () => {
    const { access } = await signedIn();
    const other = auth.createSession({ userId: 3, mfaVerified: true });
    const otherRefresh = auth.issueRefreshToken(other.sessionId);
    auth.setRefreshCookie(otherRefresh);
    expect((await logout(access)).status).toBe(204);
    expect(auth.readRefreshCookie()).toBeNull();
    expect(auth.lookupRefreshToken(otherRefresh).status).toBe('ACTIVE');
  });

  it('a token that was refreshed works for logout, the one before it still too (it is valid until it ends)', async () => {
    const { access: first } = await signedIn();
    const second = (await refresh()).data.accessToken;
    expect((await logout(first)).status).toBe(204);
    expect(await logout(second)).toMatchObject({ code: 'SESSION_ENDED' });
  });

  it('is understood by the auth service', async () => {
    const { access } = await signedIn();
    expect(await api.logout({ headers: { Authorization: `Bearer ${access}` } })).toEqual({ ok: true });
  });
});

describe('POST /auth/logout: errors keep their differences', () => {
  it('no Authorization header: 401 AUTH_REQUIRED', async () => {
    expect(await logout()).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
  });

  it.each([['Basic abc'], ['Bearer'], ['bearer abc'], ['']])('a header of "%s" is AUTH_REQUIRED', async (header) => {
    const failure = await settle(client.post('/auth/logout', undefined, { headers: { Authorization: header || ' ' } }));
    expect(failure).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
  });

  it('a token that was never issued: 401 TOKEN_INVALID', async () => {
    await signedIn();
    expect(await logout('mock-access.1.99')).toMatchObject({ status: 401, code: 'TOKEN_INVALID' });
    expect(await logout('eyJhbGciOiJIUzI1NiJ9.fake.jwt')).toMatchObject({ status: 401, code: 'TOKEN_INVALID' });
    expect(auth.getSession(1).status).toBe('ACTIVE');
  });

  it('a token whose time has passed: 401 TOKEN_EXPIRED, and the session is NOT ended (the caller refreshes first)', async () => {
    auth.authClock.set(START);
    const { access } = await signedIn();
    auth.authClock.advance(900_000);
    const failure = await logout(access);
    expect(failure).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    expect(describeAuthError(failure).kind).toBe('tokenExpired');
    expect(auth.getSession(1).status).toBe('ACTIVE');
    expect(auth.readRefreshCookie()).not.toBeNull();
  });

  it('a valid token of a session that was revoked by reuse: 401 SESSION_ENDED', async () => {
    const { access, refreshToken: old } = await signedIn();
    await refresh();
    auth.setRefreshCookie(old);
    await refresh();
    expect(await logout(access)).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
  });

  it('a valid token of a session whose end has passed (the token itself still live): SESSION_ENDED', async () => {
    const session = auth.createSession({ userId: 1 });
    const { token } = auth.issueAccessToken(session.sessionId);
    auth.revokeSession(session.sessionId, 'ADMIN');
    expect(await logout(token)).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
  });

  it('the four failures are different answers (nothing is flattened into one error)', async () => {
    const { access } = await signedIn();
    auth.authClock.set(START);
    const codes = [(await logout()).code, (await logout('nope')).code];
    auth.authClock.advance(900_000);
    codes.push((await logout(access)).code);
    const fresh = auth.createSession({ userId: 1 });
    const { token } = auth.issueAccessToken(fresh.sessionId);
    auth.revokeSession(fresh.sessionId);
    codes.push((await logout(token)).code);
    expect(codes).toEqual(['AUTH_REQUIRED', 'TOKEN_INVALID', 'TOKEN_EXPIRED', 'SESSION_ENDED']);
  });
});

describe('scenarios, logs and boundaries', () => {
  it('the auth error scenario applies to refresh and logout, scoped to the "auth" domain', async () => {
    const { access } = await signedIn();
    setScenario({ name: 'error', status: 503, domains: ['auth'] });
    expect(await refresh()).toMatchObject({ status: 503, code: 'DATABASE_BUSY', retryAfterSeconds: 2 });
    expect(await logout(access)).toMatchObject({ status: 503 });
    expect(describeAuthError(await refresh()).endsSession).toBe(false); // an outage is not "session ended"
    expect(auth.getSession(1).status).toBe('ACTIVE');
    expect(auth.readRefreshCookie()).not.toBeNull();
  });

  it.each([[503, 'DATABASE_BUSY'], [503, 'SERVICE_UNAVAILABLE'], [503, 'OUTCOME_UNCONFIRMED'], [500, 'INTERNAL_ERROR']])('service failure %i %s clears the web cookie', async (status, code) => {
    await signedIn();
    setScenario({ name: 'refreshServiceError', status, code, domains: ['auth'] });
    expect(await refresh()).toMatchObject({ status, code });
    expect(auth.readRefreshCookie()).toBeNull();
    setScenario('success');
    expect(await refresh()).toMatchObject({ status: 401, code: 'REFRESH_TOKEN_INVALID' });
  });

  it('ORIGIN_NOT_ALLOWED can be shown through a scenario (the mock can not see a browser Origin)', async () => {
    await signedIn();
    setScenario({ name: 'error', status: 403, code: 'ORIGIN_NOT_ALLOWED', domains: ['auth'] });
    const failure = await refresh();
    expect(failure).toMatchObject({ status: 403, code: 'ORIGIN_NOT_ALLOWED' });
    expect(describeAuthError(failure)).toMatchObject({ kind: 'originNotAllowed', endsSession: false });
  });

  it('a network failure is the client\'s NETWORK_ERROR', async () => {
    const { server } = await import('./server.js');
    const { http, HttpResponse } = await import('msw');
    server.use(http.post('*/api/v1/auth/refresh', () => HttpResponse.error()));
    expect((await refresh()).code).toBe(ERROR_CODES.NETWORK_ERROR);
  });

  it('nothing is logged and nothing is written to storage', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((n) => vi.spyOn(console, n).mockImplementation(() => {}));
    const { access } = await signedIn();
    await refresh();
    await logout(access);
    await refresh();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('GET /me now needs a Bearer token (authMe.test.js), and a business POST other than placing, cancelling an order or starting a new run is not mocked', async () => {
    expect((await settle(client.get('/me'))).code).toBe('AUTH_REQUIRED');
    expect((await settle(client.post('/orders/8/replace', {}))).code).toBe(ERROR_CODES.NETWORK_ERROR);
    expect((await settle(client.put('/auth/refresh', {}))).code).toBe(ERROR_CODES.NETWORK_ERROR);
  });

  it('the password phrase still never appears in an answer', async () => {
    const response = await rawPost('/auth/refresh');
    expect(await response.text()).not.toContain(MOCK_ONLY_SIGN_IN_PHRASE);
  });
});
