import { beforeEach, describe, expect, it } from 'vitest';
import { ACCESS_TOKEN_TTL_SECONDS, CODES_PER_WINDOW, CODE_TTL_SECONDS, LOGIN_LOCK_SECONDS, LOGIN_MAX_FAILED_ATTEMPTS, MAX_CODE_ATTEMPTS, SESSION_TTL_SECONDS } from './constants.js';
import { authClock } from './clock.js';
import { MOCK_ONLY_VERIFICATION_CODE } from './credentials.js';
import * as auth from './state.js';

const START = '2026-12-14T08:00:00Z';
const RAKA = 1;
const PENGGUNA_BARU = 2;
const SINTA = 3;
const PERANGKAT_DIHAPUS = 5;
const SUSPENDED = 7;

beforeEach(() => auth.resetAuthMock({ now: START }));

describe('initial state', () => {
  it('is empty: no session, no token, no cookie, no challenge, no lock', () => {
    expect(auth.listSessions()).toEqual([]);
    expect(auth.readRefreshCookie()).toBeNull();
    expect(auth.lookupAccessToken('mock-access.1.1')).toEqual({ status: 'UNKNOWN', record: null });
    expect(auth.lookupRefreshToken('mock-refresh.1.1')).toBeNull();
    expect(auth.getChallenge('mock-challenge-000001'.padEnd(43, 'x'))).toBeNull();
    expect(auth.isAccountLocked(RAKA)).toBe(false);
    expect(auth.failedLoginCount(RAKA)).toBe(0);
  });

  it('starts with the device state each user declares', () => {
    expect(auth.getDeviceStatus(RAKA)).toBe('TRUSTED');
    expect(auth.getDeviceStatus(PENGGUNA_BARU)).toBe('NEW');
    expect(auth.getDeviceStatus(PERANGKAT_DIHAPUS)).toBe('REVOKED');
  });

  it('uses the clock it was reset with', () => {
    expect(authClock.nowIso()).toBe(START);
    expect(authClock.frozen).toBe(true);
    auth.resetAuthMock();
    expect(authClock.frozen).toBe(false);
  });
});

describe('sessions', () => {
  it('creating one gives an ACTIVE session that ends SESSION_TTL_SECONDS later (absolute)', () => {
    const session = auth.createSession({ userId: RAKA });
    expect(session).toMatchObject({ sessionId: 1, userId: RAKA, status: 'ACTIVE', createdAt: START, expiresAt: '2026-12-21T08:00:00Z', mfaVerified: false, revokedReason: null });
    expect(SESSION_TTL_SECONDS).toBe(7 * 24 * 3600);
    expect(auth.isSessionUsable(1)).toBe(true);
  });

  it('ids count up, and mfaVerified is only true when asked', () => {
    expect(auth.createSession({ userId: RAKA }).sessionId).toBe(1);
    expect(auth.createSession({ userId: SINTA, mfaVerified: true })).toMatchObject({ sessionId: 2, mfaVerified: true });
    expect(auth.createSession({ userId: SINTA, mfaVerified: 'yes' }).mfaVerified).toBe(false);
  });

  it('refuses an unknown user', () => {
    expect(() => auth.createSession({ userId: 99 })).toThrow(RangeError);
    expect(auth.listSessions()).toEqual([]);
  });

  it('becomes EXPIRED when its time has passed, without any request', () => {
    auth.createSession({ userId: RAKA });
    authClock.advance(SESSION_TTL_SECONDS * 1000 - 1);
    expect(auth.getSession(1).status).toBe('ACTIVE');
    authClock.advance(1);
    expect(auth.getSession(1).status).toBe('EXPIRED');
    expect(auth.isSessionUsable(1)).toBe(false);
  });

  it('is not usable when its user is not active', () => {
    auth.createSession({ userId: SUSPENDED });
    expect(auth.isSessionUsable(1)).toBe(false);
  });

  it('revoking ends it, with a reason, and is safe to repeat', () => {
    auth.createSession({ userId: RAKA });
    expect(auth.revokeSession(1, 'LOGOUT')).toBe(true);
    expect(auth.getSession(1)).toMatchObject({ status: 'REVOKED', revokedReason: 'LOGOUT' });
    expect(auth.isSessionUsable(1)).toBe(false);
    expect(auth.revokeSession(1, 'LOGOUT')).toBe(false);
    expect(auth.revokeSession(99)).toBe(false);
  });

  it('returns copies', () => {
    auth.createSession({ userId: RAKA });
    auth.getSession(1).status = 'REVOKED';
    expect(auth.getSession(1).status).toBe('ACTIVE');
  });
});

describe('access tokens', () => {
  it('are opaque texts that are obviously not real, valid for 15 minutes', () => {
    auth.createSession({ userId: RAKA });
    const { token, expiresAt } = auth.issueAccessToken(1);
    expect(token).toMatch(/^mock-access\./);
    expect(expiresAt).toBe('2026-12-14T08:15:00Z');
    expect(ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    expect(auth.lookupAccessToken(token)).toMatchObject({ status: 'VALID', record: { sessionId: 1, userId: RAKA } });
  });

  it('every token is different', () => {
    auth.createSession({ userId: RAKA });
    const tokens = new Set([auth.issueAccessToken(1).token, auth.issueAccessToken(1).token, auth.issueAccessToken(1).token]);
    expect(tokens.size).toBe(3);
  });

  it('are EXPIRED exactly when their time is reached', () => {
    auth.createSession({ userId: RAKA });
    const { token } = auth.issueAccessToken(1);
    authClock.advance(899_999);
    expect(auth.lookupAccessToken(token).status).toBe('VALID');
    authClock.advance(1);
    expect(auth.lookupAccessToken(token).status).toBe('EXPIRED');
    expect(auth.lookupAccessToken(token).record).not.toBeNull(); // an expired token is told apart from an unknown one
  });

  it('an unknown or malformed token is UNKNOWN (the backend answers TOKEN_INVALID)', () => {
    for (const token of ['mock-access.1.99', 'eyJhbGciOi.fake.jwt', '', null, undefined, 42]) {
      expect(auth.lookupAccessToken(token)).toEqual({ status: 'UNKNOWN', record: null });
    }
  });

  it('stay VALID after logout: the SESSION decides (the backend answers SESSION_ENDED)', () => {
    auth.createSession({ userId: RAKA });
    const { token } = auth.issueAccessToken(1);
    auth.revokeSession(1);
    expect(auth.lookupAccessToken(token).status).toBe('VALID');
    expect(auth.isSessionUsable(auth.lookupAccessToken(token).record.sessionId)).toBe(false);
  });

  it('can only be issued for a session that exists', () => {
    expect(() => auth.issueAccessToken(5)).toThrow(RangeError);
  });
});

describe('refresh tokens: the lifecycle', () => {
  const start = () => {
    auth.createSession({ userId: RAKA });
    return auth.issueRefreshToken(1);
  };

  it('a new one is ACTIVE and never outlives its session', () => {
    const token = start();
    expect(token).toMatch(/^mock-refresh\./);
    expect(auth.lookupRefreshToken(token)).toMatchObject({ status: 'ACTIVE', sessionId: 1, parentToken: null, expiresAt: auth.getSession(1).expiresAt });
  });

  it('rotation: the old one becomes ROTATED and a new ACTIVE one points back to it', () => {
    const first = start();
    const outcome = auth.rotateRefreshToken(first);
    expect(outcome).toMatchObject({ kind: 'ROTATED', sessionId: 1, userId: RAKA });
    expect(outcome.refreshToken).not.toBe(first);
    expect(auth.lookupRefreshToken(first).status).toBe('ROTATED');
    expect(auth.lookupRefreshToken(outcome.refreshToken)).toMatchObject({ status: 'ACTIVE', parentToken: first });
  });

  it('a chain of rotations keeps exactly one ACTIVE token', () => {
    let token = start();
    const seen = [token];
    for (let i = 0; i < 4; i += 1) {
      token = auth.rotateRefreshToken(token).refreshToken;
      seen.push(token);
    }
    const statuses = seen.map((t) => auth.lookupRefreshToken(t).status);
    expect(statuses).toEqual(['ROTATED', 'ROTATED', 'ROTATED', 'ROTATED', 'ACTIVE']);
  });

  it('using an OLD token again is REUSED: the whole session is revoked, and so is its active token', () => {
    const first = start();
    const second = auth.rotateRefreshToken(first).refreshToken;
    expect(auth.rotateRefreshToken(first)).toEqual({ kind: 'REUSED', sessionId: 1 });
    expect(auth.getSession(1)).toMatchObject({ status: 'REVOKED', revokedReason: 'REFRESH_REUSE' });
    expect(auth.lookupRefreshToken(second).status).toBe('REVOKED');
    expect(auth.rotateRefreshToken(second)).toEqual({ kind: 'REUSED', sessionId: 1 }); // even the newest token is dead now
  });

  it('a REVOKED token (logout) is REUSED too, as in the backend', () => {
    const token = start();
    auth.revokeSession(1, 'LOGOUT');
    expect(auth.lookupRefreshToken(token).status).toBe('REVOKED');
    expect(auth.rotateRefreshToken(token).kind).toBe('REUSED');
  });

  it('an unknown token is INVALID and touches nothing', () => {
    start();
    expect(auth.rotateRefreshToken('mock-refresh.9.9')).toEqual({ kind: 'INVALID' });
    expect(auth.rotateRefreshToken(null)).toEqual({ kind: 'INVALID' });
    expect(auth.rotateRefreshToken(undefined)).toEqual({ kind: 'INVALID' });
    expect(auth.getSession(1).status).toBe('ACTIVE');
  });

  it('after the session ends the token is EXPIRED (the backend answers SESSION_EXPIRED), and the session is EXPIRED', () => {
    const token = start();
    authClock.advance(SESSION_TTL_SECONDS * 1000);
    expect(auth.rotateRefreshToken(token)).toEqual({ kind: 'EXPIRED', sessionId: 1 });
    expect(auth.getSession(1).status).toBe('EXPIRED');
  });

  it('the session end is absolute: rotating does not extend it', () => {
    const first = start();
    authClock.advance(3 * 24 * 3600 * 1000);
    const second = auth.rotateRefreshToken(first).refreshToken;
    expect(auth.lookupRefreshToken(second).expiresAt).toBe('2026-12-21T08:00:00Z');
    authClock.advance(4 * 24 * 3600 * 1000);
    expect(auth.rotateRefreshToken(second).kind).toBe('EXPIRED');
  });

  it('is EXPIRED when the user is no longer active', () => {
    auth.createSession({ userId: SUSPENDED });
    const token = auth.issueRefreshToken(1);
    expect(auth.rotateRefreshToken(token).kind).toBe('EXPIRED');
  });

  it('revoking a session revokes its ACTIVE tokens only, and other sessions are not touched', () => {
    const one = start();
    auth.createSession({ userId: SINTA });
    const other = auth.issueRefreshToken(2);
    auth.revokeSession(1);
    expect(auth.lookupRefreshToken(one).status).toBe('REVOKED');
    expect(auth.lookupRefreshToken(other).status).toBe('ACTIVE');
    expect(auth.rotateRefreshToken(other).kind).toBe('ROTATED');
  });

  it('can only be issued for a session that exists', () => {
    expect(() => auth.issueRefreshToken(7)).toThrow(RangeError);
  });

  it('does not touch the cookie jar by itself', () => {
    const token = start();
    auth.rotateRefreshToken(token);
    expect(auth.readRefreshCookie()).toBeNull();
  });
});

describe('the simulated cookie jar', () => {
  it('starts empty, and holds one text', () => {
    expect(auth.readRefreshCookie()).toBeNull();
    auth.setRefreshCookie('mock-refresh.1.1');
    expect(auth.readRefreshCookie()).toBe('mock-refresh.1.1');
  });

  it('can be cleared, and replaced by an older value (another tab, or an attacker)', () => {
    auth.setRefreshCookie('mock-refresh.1.1');
    auth.setRefreshCookie('mock-refresh.1.0');
    expect(auth.readRefreshCookie()).toBe('mock-refresh.1.0');
    auth.clearRefreshCookie();
    expect(auth.readRefreshCookie()).toBeNull();
  });

  it.each([[42], [{}], [['x']], [undefined], [true]])('refuses %j', (value) => {
    expect(() => auth.setRefreshCookie(value)).toThrow(TypeError);
  });

  it('is a variable in memory: no real cookie and no storage is used', () => {
    auth.setRefreshCookie('mock-refresh.1.1');
    expect(document.cookie).toBe('');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

describe('device trust', () => {
  it('trusting a new device makes it TRUSTED, and a removed device can not be trusted again', () => {
    auth.trustDevice(PENGGUNA_BARU);
    expect(auth.getDeviceStatus(PENGGUNA_BARU)).toBe('TRUSTED');
    auth.trustDevice(PERANGKAT_DIHAPUS);
    expect(auth.getDeviceStatus(PERANGKAT_DIHAPUS)).toBe('REVOKED');
  });

  it('the owner can remove a device (test hook)', () => {
    auth.revokeDevice(RAKA);
    expect(auth.getDeviceStatus(RAKA)).toBe('REVOKED');
  });

  it('an unknown user stands as a NEW device', () => {
    expect(auth.getDeviceStatus(99)).toBe('NEW');
  });

  it('says why a code is needed: staff always, other users on a device that is not TRUSTED', () => {
    expect(auth.codePurposeFor(RAKA)).toBeNull();
    expect(auth.codePurposeFor(PENGGUNA_BARU)).toBe('NEW_DEVICE_SIGN_IN');
    expect(auth.codePurposeFor(SINTA)).toBe('STAFF_SIGN_IN');
    auth.trustDevice(SINTA);
    expect(auth.codePurposeFor(SINTA)).toBe('STAFF_SIGN_IN'); // trust never skips staff verification
    auth.trustDevice(PENGGUNA_BARU);
    expect(auth.codePurposeFor(PENGGUNA_BARU)).toBeNull();
    expect(auth.codePurposeFor(99)).toBeNull();
  });
});

describe('verification challenges', () => {
  const issue = (userId = PENGGUNA_BARU, purpose = 'NEW_DEVICE_SIGN_IN') => auth.createChallenge({ userId, purpose });

  it('a new one is PENDING for CODE_TTL_SECONDS with all attempts left, and its id has the contract\'s shape', () => {
    const challenge = issue();
    expect(challenge).toMatchObject({ userId: PENGGUNA_BARU, purpose: 'NEW_DEVICE_SIGN_IN', status: 'PENDING', attemptCount: 0, attemptsLeft: MAX_CODE_ATTEMPTS, createdAt: START, expiresAt: '2026-12-14T08:10:00Z' });
    expect(challenge.challengeId).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(CODE_TTL_SECONDS).toBe(600);
    expect(auth.getChallenge(challenge.challengeId)).toEqual(challenge);
  });

  it('ids are different', () => {
    expect(issue().challengeId).not.toBe(issue().challengeId);
  });

  it('knows the purposes of the contract only, and real users only', () => {
    expect(() => auth.createChallenge({ userId: PENGGUNA_BARU, purpose: 'LOGIN' })).toThrow(RangeError);
    expect(() => auth.createChallenge({ userId: 99, purpose: 'STAFF_SIGN_IN' })).toThrow(RangeError);
  });

  it('a new code replaces the older pending one of the same user (it is CANCELED)', () => {
    const first = issue();
    const second = issue();
    expect(auth.getChallenge(first.challengeId).status).toBe('CANCELED');
    expect(auth.getChallenge(second.challengeId).status).toBe('PENDING');
  });

  it('another user\'s pending code is not touched', () => {
    const mine = issue(PENGGUNA_BARU);
    const staff = issue(SINTA, 'STAFF_SIGN_IN');
    expect(auth.getChallenge(mine.challengeId).status).toBe('PENDING');
    expect(auth.getChallenge(staff.challengeId).status).toBe('PENDING');
  });

  it('expires when its time is reached', () => {
    const { challengeId } = issue();
    authClock.advance(CODE_TTL_SECONDS * 1000 - 1);
    expect(auth.getChallenge(challengeId).status).toBe('PENDING');
    authClock.advance(1);
    expect(auth.getChallenge(challengeId).status).toBe('EXPIRED');
  });

  it('the only code that matches is the mock code', () => {
    expect(auth.codeMatches(MOCK_ONLY_VERIFICATION_CODE)).toBe(true);
    for (const wrong of ['000000', '42424', '4242421', 424242, null, undefined, '']) expect(auth.codeMatches(wrong)).toBe(false);
  });

  it('wrong codes use attempts up, and the fifth ends the challenge', () => {
    const { challengeId } = issue();
    const results = [];
    for (let i = 0; i < MAX_CODE_ATTEMPTS; i += 1) results.push(auth.recordWrongCode(challengeId));
    expect(results.map((r) => r.attemptsLeft)).toEqual([4, 3, 2, 1, 0]);
    expect(results.map((r) => r.failed)).toEqual([false, false, false, false, true]);
    expect(auth.getChallenge(challengeId)).toMatchObject({ status: 'FAILED', attemptsLeft: 0 });
  });

  it('attempts never go below zero', () => {
    const { challengeId } = issue();
    for (let i = 0; i < 8; i += 1) auth.recordWrongCode(challengeId);
    expect(auth.getChallenge(challengeId).attemptsLeft).toBe(0);
  });

  it('a wrong code for an unknown challenge is null', () => {
    expect(auth.recordWrongCode('nope')).toBeNull();
  });

  it('the right code uses the challenge up (VERIFIED)', () => {
    const { challengeId } = issue();
    expect(auth.markChallengeVerified(challengeId)).toBe(true);
    expect(auth.getChallenge(challengeId).status).toBe('VERIFIED');
    expect(auth.markChallengeVerified('nope')).toBe(false);
  });

  it('counts the codes sent in the last 15 minutes, and stops at CODES_PER_WINDOW', () => {
    expect(auth.canIssueCode(PENGGUNA_BARU)).toBe(true);
    for (let i = 0; i < CODES_PER_WINDOW; i += 1) issue();
    expect(auth.codesIssuedInWindow(PENGGUNA_BARU)).toBe(CODES_PER_WINDOW);
    expect(auth.canIssueCode(PENGGUNA_BARU)).toBe(false);
    expect(auth.canIssueCode(SINTA)).toBe(true); // per user
  });

  it('the window moves on with the clock', () => {
    for (let i = 0; i < CODES_PER_WINDOW; i += 1) issue();
    authClock.advance(15 * 60 * 1000);
    expect(auth.codesIssuedInWindow(PENGGUNA_BARU)).toBe(0);
    expect(auth.canIssueCode(PENGGUNA_BARU)).toBe(true);
  });

  it('returns copies', () => {
    const { challengeId } = issue();
    auth.getChallenge(challengeId).status = 'VERIFIED';
    expect(auth.getChallenge(challengeId).status).toBe('PENDING');
  });
});

describe('failed sign-ins and the lock', () => {
  it('count up, and the fifth wrong password locks the account for 15 minutes', () => {
    const results = [];
    for (let i = 0; i < LOGIN_MAX_FAILED_ATTEMPTS; i += 1) results.push(auth.recordFailedLogin(RAKA));
    expect(results.map((r) => r.count)).toEqual([1, 2, 3, 4, 5]);
    expect(results.map((r) => r.locked)).toEqual([false, false, false, false, true]);
    expect(results.at(-1).lockedUntil).toBe('2026-12-14T08:15:00Z');
    expect(LOGIN_LOCK_SECONDS).toBe(900);
    expect(auth.isAccountLocked(RAKA)).toBe(true);
  });

  it('is not locked before the limit', () => {
    for (let i = 0; i < LOGIN_MAX_FAILED_ATTEMPTS - 1; i += 1) auth.recordFailedLogin(RAKA);
    expect(auth.isAccountLocked(RAKA)).toBe(false);
    expect(auth.failedLoginCount(RAKA)).toBe(4);
  });

  it('the lock ends when its time is reached, and the counter starts again', () => {
    for (let i = 0; i < LOGIN_MAX_FAILED_ATTEMPTS; i += 1) auth.recordFailedLogin(RAKA);
    authClock.advance(LOGIN_LOCK_SECONDS * 1000 - 1);
    expect(auth.isAccountLocked(RAKA)).toBe(true);
    authClock.advance(1);
    expect(auth.isAccountLocked(RAKA)).toBe(false);
    expect(auth.failedLoginCount(RAKA)).toBe(0);
    expect(auth.recordFailedLogin(RAKA)).toMatchObject({ count: 1, locked: false });
  });

  it('a right password resets the counter', () => {
    auth.recordFailedLogin(RAKA);
    auth.recordFailedLogin(RAKA);
    auth.recordSuccessfulLogin(RAKA);
    expect(auth.failedLoginCount(RAKA)).toBe(0);
  });

  it('one user\'s failures never lock another', () => {
    for (let i = 0; i < LOGIN_MAX_FAILED_ATTEMPTS; i += 1) auth.recordFailedLogin(RAKA);
    expect(auth.isAccountLocked(SINTA)).toBe(false);
    expect(auth.failedLoginCount(SINTA)).toBe(0);
  });
});

describe('reset', () => {
  const fill = () => {
    auth.createSession({ userId: RAKA });
    auth.setRefreshCookie(auth.issueRefreshToken(1));
    auth.issueAccessToken(1);
    auth.createChallenge({ userId: PENGGUNA_BARU, purpose: 'NEW_DEVICE_SIGN_IN' });
    auth.trustDevice(PENGGUNA_BARU);
    auth.revokeDevice(RAKA);
    for (let i = 0; i < LOGIN_MAX_FAILED_ATTEMPTS; i += 1) auth.recordFailedLogin(SINTA);
    authClock.advance(12_345);
  };

  it('forgets everything', () => {
    fill();
    auth.resetAuthMock();
    expect(auth.listSessions()).toEqual([]);
    expect(auth.readRefreshCookie()).toBeNull();
    expect(auth.lookupAccessToken('mock-access.1.1').status).toBe('UNKNOWN');
    expect(auth.lookupRefreshToken('mock-refresh.1.1')).toBeNull();
    expect(auth.getChallenge('mock-challenge-000001'.padEnd(43, 'x'))).toBeNull();
    expect(auth.isAccountLocked(SINTA)).toBe(false);
    expect(auth.codesIssuedInWindow(PENGGUNA_BARU)).toBe(0);
  });

  it('puts device trust back to what the users declare', () => {
    fill();
    auth.resetAuthMock();
    expect(auth.getDeviceStatus(PENGGUNA_BARU)).toBe('NEW');
    expect(auth.getDeviceStatus(RAKA)).toBe('TRUSTED');
  });

  it('starts the counters again, so the first session and token are number 1 again', () => {
    fill();
    auth.resetAuthMock();
    expect(auth.createSession({ userId: RAKA }).sessionId).toBe(1);
    expect(auth.issueAccessToken(1).token).toBe('mock-access.1.1');
    expect(auth.issueRefreshToken(1)).toBe('mock-refresh.1.1');
  });

  it('sets the clock back to the real time, or to the moment it is given', () => {
    fill();
    auth.resetAuthMock();
    expect(authClock.frozen).toBe(false);
    auth.resetAuthMock({ now: START });
    expect(authClock.nowIso()).toBe(START);
  });
});

describe('isolation between tests (each of these tests starts from nothing, whatever ran before)', () => {
  it.each([[1], [2], [3]])('test %i sees an empty state, then leaves a lot behind', () => {
    expect(auth.listSessions()).toEqual([]);
    expect(auth.readRefreshCookie()).toBeNull();
    expect(auth.getDeviceStatus(PENGGUNA_BARU)).toBe('NEW');
    expect(auth.failedLoginCount(RAKA)).toBe(0);
    auth.createSession({ userId: RAKA });
    auth.setRefreshCookie('mock-refresh.left.behind');
    auth.trustDevice(PENGGUNA_BARU);
    auth.recordFailedLogin(RAKA);
    authClock.advance(1_000_000);
  });
});

describe('nothing leaves this module', () => {
  it('no request is made and nothing is written to storage', () => {
    const fillStorageBefore = [localStorage.length, sessionStorage.length];
    auth.createSession({ userId: RAKA });
    auth.issueAccessToken(1);
    auth.setRefreshCookie(auth.issueRefreshToken(1));
    auth.createChallenge({ userId: PENGGUNA_BARU, purpose: 'NEW_DEVICE_SIGN_IN' });
    expect([localStorage.length, sessionStorage.length]).toEqual(fillStorageBefore);
    expect(document.cookie).toBe('');
    expect(Object.keys(window).filter((key) => /mock|token|bions/i.test(key))).toEqual([]);
  });
});
