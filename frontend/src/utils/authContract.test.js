import { describe, expect, it } from 'vitest';
import {
  activeStaffRoleCodes,
  canOpenWebApp,
  normalizeChallenge,
  normalizeProfile,
  normalizeStaffRole,
  normalizeTokenResponse,
  normalizeUser,
  parseSessionTimes,
} from './authContract.js';

const USER = { userId: 1, username: 'raka_demo', role: 'CUSTOMER', status: 'ACTIVE', email: 'raka.demo@example.test', emailVerified: true };
const TOKENS = {
  accessToken: 'header.payload.signature',
  tokenType: 'Bearer',
  accessTokenExpiresAt: '2026-12-14T08:15:00Z',
  refreshTokenExpiresAt: '2026-12-21T08:00:00Z',
  user: USER,
};
const CHALLENGE = { status: 'CODE_REQUIRED', challengeId: 'Zm9vYmFyLWRldmljZS1rZXktZXhhbXBsZS0xMjM0NTY', purpose: 'STAFF_SIGN_IN', method: 'EMAIL', sentTo: 'b*******@example.com', expiresAt: '2026-12-14T08:10:00Z', attemptsLeft: 5 };

describe('normalizeUser (schema User)', () => {
  it('keeps the contract fields and marks staff roles "not loaded"', () => {
    expect(normalizeUser(USER)).toEqual({ ...USER, staffRoles: null });
  });

  it('drops everything else, including anything that looks like a secret', () => {
    const result = normalizeUser({ ...USER, passwordHash: 'x', refreshToken: 'y', isAdmin: true, __proto__: { polluted: true } });
    expect(Object.keys(result).sort()).toEqual(['email', 'emailVerified', 'role', 'staffRoles', 'status', 'userId', 'username']);
  });

  it('is frozen', () => {
    expect(Object.isFrozen(normalizeUser(USER))).toBe(true);
  });

  it.each([['CUSTOMER'], ['STAFF'], ['SYSTEM']])('accepts the role %s', (role) => {
    expect(normalizeUser({ ...USER, role }).role).toBe(role);
  });

  it.each([['customer'], ['ADMIN'], ['GUEST'], [''], [null], [undefined], [1], [['CUSTOMER']]])('rejects the role %j', (role) => {
    expect(() => normalizeUser({ ...USER, role })).toThrow(TypeError);
  });

  it.each([[0], [-1], [1.5], ['1'], [null], [undefined], [Number.MAX_SAFE_INTEGER + 1]])('rejects the userId %j', (userId) => {
    expect(() => normalizeUser({ ...USER, userId })).toThrow(TypeError);
  });

  it.each([[''], [null], [5], ['x'.repeat(51)]])('rejects the username %j', (username) => {
    expect(() => normalizeUser({ ...USER, username })).toThrow(TypeError);
  });

  it.each([[null], [undefined], ['text'], [[]], [42]])('rejects a user that is %j', (raw) => {
    expect(() => normalizeUser(raw)).toThrow(TypeError);
  });

  it('keeps only valid optional fields: status, email and emailVerified fall back to null, null and false', () => {
    expect(normalizeUser({ userId: 1, username: 'abc', role: 'CUSTOMER' })).toMatchObject({ status: null, email: null, emailVerified: false });
    expect(normalizeUser({ ...USER, status: 'WEIRD', email: 5, emailVerified: 'yes' })).toMatchObject({ status: null, email: null, emailVerified: false });
    expect(normalizeUser({ ...USER, email: null }).email).toBeNull();
  });
});

describe('normalizeStaffRole and normalizeProfile (schema Profile)', () => {
  it('a staff role is an object { code, expiresAt }', () => {
    expect(normalizeStaffRole({ code: 'SUPPORT', expiresAt: null })).toEqual({ code: 'SUPPORT', expiresAt: null });
    expect(normalizeStaffRole({ code: 'ADMIN', expiresAt: '2999-01-01T00:00:00Z' })).toEqual({ code: 'ADMIN', expiresAt: '2999-01-01T00:00:00Z' });
    expect(normalizeStaffRole({ code: 'ADMIN' })).toEqual({ code: 'ADMIN', expiresAt: null });
  });

  it.each([
    ['a string', 'SUPPORT'],
    ['null', null],
    ['a list', ['SUPPORT']],
    ['a missing code', { expiresAt: null }],
    ['a code that is not text', { code: 5, expiresAt: null }],
    ['a lowercase code', { code: 'support', expiresAt: null }],
    ['a code with a space', { code: 'SUP PORT', expiresAt: null }],
    ['an end time that is not UTC', { code: 'ADMIN', expiresAt: '2999-01-01' }],
    ['an end time with an offset', { code: 'ADMIN', expiresAt: '2999-01-01T00:00:00+07:00' }],
    ['an end time that is not a date', { code: 'ADMIN', expiresAt: 'never' }],
    ['an end time that is a number', { code: 'ADMIN', expiresAt: 4102444800 }],
  ])('refuses %s', (_label, raw) => {
    expect(() => normalizeStaffRole(raw)).toThrow(TypeError);
  });

  it('a STAFF profile keeps its roles as objects', () => {
    const profile = normalizeProfile({ ...USER, role: 'STAFF', staffRoles: [{ code: 'SUPPORT', expiresAt: null }, { code: 'ADMIN', expiresAt: '2999-01-01T00:00:00Z' }] });
    expect(profile.staffRoles).toEqual([{ code: 'SUPPORT', expiresAt: null }, { code: 'ADMIN', expiresAt: '2999-01-01T00:00:00Z' }]);
    expect(Object.isFrozen(profile.staffRoles)).toBe(true);
    expect(Object.isFrozen(profile.staffRoles[0])).toBe(true);
  });

  it('requires staffRoles to be a list of objects', () => {
    for (const staffRoles of [undefined, null, 'ADMIN', {}, ['ADMIN'], [{ code: 'ADMIN' }, 'SUPPORT']]) {
      expect(() => normalizeProfile({ ...USER, role: 'STAFF', staffRoles })).toThrow(TypeError);
    }
  });

  it('a customer has no staff grants: whatever the server sent is dropped', () => {
    expect(normalizeProfile({ ...USER, role: 'CUSTOMER', staffRoles: [{ code: 'ADMIN', expiresAt: null }] }).staffRoles).toEqual([]);
  });

  it('a SYSTEM user has no staff grants either', () => {
    expect(normalizeProfile({ ...USER, role: 'SYSTEM', staffRoles: [{ code: 'ADMIN', expiresAt: null }] }).staffRoles).toEqual([]);
  });

  it('the three roles are told apart', () => {
    const roles = ['CUSTOMER', 'STAFF', 'SYSTEM'].map((role) => normalizeProfile({ ...USER, role, staffRoles: [] }).role);
    expect(roles).toEqual(['CUSTOMER', 'STAFF', 'SYSTEM']);
  });

  it('does not share references with the input', () => {
    const input = { ...USER, role: 'STAFF', staffRoles: [{ code: 'SUPPORT', expiresAt: null }] };
    const profile = normalizeProfile(input);
    input.staffRoles[0].code = 'ADMIN';
    expect(profile.staffRoles[0].code).toBe('SUPPORT');
  });
});

describe('activeStaffRoleCodes: an expired role is not active', () => {
  const NOW = Date.parse('2026-12-14T08:00:00Z');
  const role = (code, expiresAt) => ({ code, expiresAt });

  it('keeps roles with no end and roles that end in the future', () => {
    expect(activeStaffRoleCodes({ staffRoles: [role('SUPPORT', null), role('ADMIN', '2999-01-01T00:00:00Z')] }, NOW)).toEqual(['SUPPORT', 'ADMIN']);
  });

  it('drops roles that ended in the past, and one that ends exactly now', () => {
    expect(activeStaffRoleCodes({ staffRoles: [role('SUPPORT', '2026-12-14T07:59:59Z'), role('ADMIN', '2026-12-14T08:00:00Z'), role('MODERATOR', '2026-12-14T08:00:01Z')] }, NOW)).toEqual(['MODERATOR']);
  });

  it('uses the real clock by default', () => {
    expect(activeStaffRoleCodes({ staffRoles: [role('A1', '2000-01-01T00:00:00Z'), role('B2', '2999-01-01T00:00:00Z')] })).toEqual(['B2']);
  });

  it.each([[null], [undefined], [{}], [{ staffRoles: null }], [{ staffRoles: 'ADMIN' }], [{ staffRoles: ['ADMIN'] }], [{ staffRoles: [null, 5, {}] }], [{ staffRoles: [{ code: 'X1', expiresAt: 'broken' }] }], [{ staffRoles: [{ code: 'X1', expiresAt: 123 }] }]])(
    'gives nothing for %j (anything unexpected is not active)',
    (user) => {
      expect(activeStaffRoleCodes(user, NOW)).toEqual([]);
    },
  );
});

describe('normalizeTokenResponse (schema TokenResponse, browser client)', () => {
  it('keeps the access token, its end, the SESSION end (refreshTokenExpiresAt) and the user', () => {
    const result = normalizeTokenResponse(TOKENS);
    expect(result).toEqual({
      accessToken: 'header.payload.signature',
      accessTokenExpiresAt: '2026-12-14T08:15:00Z',
      sessionExpiresAt: '2026-12-21T08:00:00Z',
      user: { ...USER, staffRoles: null },
    });
  });

  it('never keeps a refresh token (a browser holds it in an HttpOnly cookie)', () => {
    const result = normalizeTokenResponse({ ...TOKENS, refreshToken: 'a-refresh-token-that-must-not-be-kept' });
    expect(JSON.stringify(result)).not.toMatch(/refresh-token-that-must/);
    expect(Object.keys(result).sort()).toEqual(['accessToken', 'accessTokenExpiresAt', 'sessionExpiresAt', 'user']);
  });

  it.each([
    ['no object', null],
    ['no access token', { ...TOKENS, accessToken: undefined }],
    ['an empty access token', { ...TOKENS, accessToken: '   ' }],
    ['a token that is not text', { ...TOKENS, accessToken: 5 }],
    ['a huge token', { ...TOKENS, accessToken: 'x'.repeat(9000) }],
    ['another token type', { ...TOKENS, tokenType: 'Basic' }],
    ['no access token end', { ...TOKENS, accessTokenExpiresAt: undefined }],
    ['a local-time end', { ...TOKENS, accessTokenExpiresAt: '2026-12-14T15:15:00+07:00' }],
    ['no session end', { ...TOKENS, refreshTokenExpiresAt: undefined }],
    ['a user with an unknown role', { ...TOKENS, user: { ...USER, role: 'GOD' } }],
    ['no user', { ...TOKENS, user: undefined }],
  ])('refuses %s', (_label, raw) => {
    expect(() => normalizeTokenResponse(raw)).toThrow(TypeError);
  });
});

describe('parseSessionTimes', () => {
  it('returns both times when they are UTC instants', () => {
    expect(parseSessionTimes({ accessTokenExpiresAt: '2026-12-14T08:15:00Z', sessionExpiresAt: '2026-12-21T08:00:00Z' })).toEqual({
      accessTokenExpiresAt: '2026-12-14T08:15:00Z',
      sessionExpiresAt: '2026-12-21T08:00:00Z',
    });
  });

  it.each([[undefined], [{}], [{ accessTokenExpiresAt: '2026-12-14T08:15:00Z' }], [{ sessionExpiresAt: '2026-12-21T08:00:00Z' }], [{ accessTokenExpiresAt: 'x', sessionExpiresAt: 'y' }]])('refuses %j', (times) => {
    expect(() => parseSessionTimes(times)).toThrow(TypeError);
  });
});

describe('normalizeChallenge (schema CodeRequired)', () => {
  it('keeps what the code screen needs', () => {
    expect(normalizeChallenge(CHALLENGE)).toEqual({
      challengeId: CHALLENGE.challengeId,
      purpose: 'STAFF_SIGN_IN',
      method: 'EMAIL',
      sentTo: 'b*******@example.com',
      expiresAt: '2026-12-14T08:10:00Z',
      attemptsLeft: 5,
    });
  });

  it('drops unknown fields, and keeps the masked address only when it is text', () => {
    expect(Object.keys(normalizeChallenge({ ...CHALLENGE, code: '123456', password: 'x' })).sort()).toEqual(['attemptsLeft', 'challengeId', 'expiresAt', 'method', 'purpose', 'sentTo']);
    expect(normalizeChallenge({ ...CHALLENGE, sentTo: 42 }).sentTo).toBeNull();
  });

  it.each([
    ['not an object', null],
    ['another status', { ...CHALLENGE, status: 'SIGNED_IN' }],
    ['a challenge id of the wrong length', { ...CHALLENGE, challengeId: 'abc' }],
    ['a challenge id with unsafe characters', { ...CHALLENGE, challengeId: `${'a'.repeat(42)}/` }],
    ['an unknown purpose', { ...CHALLENGE, purpose: 'LOGIN' }],
    ['another method', { ...CHALLENGE, method: 'SMS' }],
    ['no attempts left', { ...CHALLENGE, attemptsLeft: undefined }],
    ['negative attempts', { ...CHALLENGE, attemptsLeft: -1 }],
    ['fractional attempts', { ...CHALLENGE, attemptsLeft: 2.5 }],
    ['too many attempts', { ...CHALLENGE, attemptsLeft: 21 }],
    ['an end time that is not UTC', { ...CHALLENGE, expiresAt: '2026-12-14 08:10' }],
  ])('refuses %s', (_label, raw) => {
    expect(() => normalizeChallenge(raw)).toThrow(TypeError);
  });
});

describe('canOpenWebApp (Batch 8e-3)', () => {
  const base = { userId: 1, username: 'u', status: 'ACTIVE', staffRoles: [] };
  const now = Date.parse('2026-12-16T00:00:00Z');
  it('allows an active customer and an active staff member with an active role', () => {
    expect(canOpenWebApp({ ...base, role: 'CUSTOMER' }, now)).toBe(true);
    expect(canOpenWebApp({ ...base, role: 'CUSTOMER', status: null }, now)).toBe(true);
    expect(canOpenWebApp({ ...base, role: 'STAFF', staffRoles: [{ code: 'SUPPORT', expiresAt: null }] }, now)).toBe(true);
    expect(canOpenWebApp({ ...base, role: 'STAFF', staffRoles: [{ code: 'SUPPORT', expiresAt: '2027-01-01T00:00:00Z' }] }, now)).toBe(true);
  });
  it('refuses SYSTEM, inactive users, staff without an active role and non-profiles', () => {
    expect(canOpenWebApp({ ...base, role: 'SYSTEM' }, now)).toBe(false);
    expect(canOpenWebApp({ ...base, role: 'CUSTOMER', status: 'SUSPENDED' }, now)).toBe(false);
    expect(canOpenWebApp({ ...base, role: 'STAFF' }, now)).toBe(false);
    expect(canOpenWebApp({ ...base, role: 'STAFF', staffRoles: [{ code: 'SUPPORT', expiresAt: '2026-12-16T00:00:00Z' }] }, now)).toBe(false);
    expect(canOpenWebApp({ ...base, role: 'STAFF', staffRoles: null }, now)).toBe(false);
    expect(canOpenWebApp(null, now)).toBe(false);
    expect(canOpenWebApp('x', now)).toBe(false);
  });
});
