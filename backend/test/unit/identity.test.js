import jwt from 'jsonwebtoken';
import { createPasswordService } from '../../src/modules/identity/passwords.js';
import { createTokenService } from '../../src/modules/identity/tokens.js';
import { readCookie } from '../../src/modules/identity/refreshCookie.js';
import { createFixedClock } from '../../src/shared/clock.js';
import { staffGrantTerms } from '../../src/modules/identity/staffProvisioning.js';
import { createLogger, redact } from '../../src/shared/logger.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';

describe('password service', () => {
  const passwords = createPasswordService({ cost: 4, minLength: 15 });

  test('hashes with bcrypt and verifies', async () => {
    const hash = await passwords.hash('a-long-enough-passphrase');
    expect(hash).toMatch(/^\$2b\$04\$.{53}$/);
    expect(await passwords.verify('a-long-enough-passphrase', hash)).toBe(true);
    expect(await passwords.verify('a-different-passphrase', hash)).toBe(false);
  });

  test('without a stored hash it still runs bcrypt and returns false', async () => {
    expect(await passwords.verify('anything-at-all-here', null)).toBe(false);
  });

  test('policy: minimum length and the 72-byte bcrypt limit', () => {
    expect(() => passwords.checkPolicy('short')).toThrow(expect.objectContaining({ code: 'VALIDATION_FAILED' }));
    expect(() => passwords.checkPolicy('é'.repeat(40))).toThrow(expect.objectContaining({ code: 'VALIDATION_FAILED' })); // 80 bytes
    expect(() => passwords.checkPolicy('x'.repeat(72))).not.toThrow();
  });
});

describe('token service', () => {
  const secret = Buffer.alloc(32, 7);
  const clock = createFixedClock('2026-12-02T03:00:00.000Z');
  const tokens = createTokenService({ secret, issuer: 'bions-api', audience: 'bions-app', accessTtlSeconds: 900, clock });

  test('signs and verifies an access token', () => {
    const { token, expiresAt } = tokens.signAccessToken({ userId: 42, sessionId: 7, role: 'CUSTOMER' });
    expect(expiresAt.toISOString()).toBe('2026-12-02T03:15:00.000Z');
    expect(tokens.verifyAccessToken(token)).toEqual({ userId: 42, sessionId: 7, role: 'CUSTOMER', tokenId: expect.any(String) });
  });

  test('key change: a token signed with the previous key stays valid while that key is set', () => {
    const oldKey = Buffer.alloc(32, 1);
    const before = createTokenService({ secret: oldKey, issuer: 'bions-api', audience: 'bions-app', accessTtlSeconds: 900, clock });
    const { token } = before.signAccessToken({ userId: 5, sessionId: 9, role: 'STAFF' });
    expect(jwt.decode(token, { complete: true }).header.kid).toBe(before.currentKeyId);

    const during = createTokenService({ secret, previousSecret: oldKey, issuer: 'bions-api', audience: 'bions-app', accessTtlSeconds: 900, clock });
    expect(during.verifyAccessToken(token)).toMatchObject({ userId: 5, sessionId: 9 });
    expect(jwt.decode(during.signAccessToken({ userId: 5, sessionId: 9, role: 'STAFF' }).token, { complete: true }).header.kid).toBe(tokens.currentKeyId);

    // After the change is finished (previous key removed), the old token is refused.
    expect(() => tokens.verifyAccessToken(token)).toThrow(expect.objectContaining({ code: 'TOKEN_INVALID' }));
    // A forged kid gets nowhere either.
    const forged = jwt.sign({ sid: 1, role: 'CUSTOMER' }, Buffer.alloc(32, 9), { algorithm: 'HS256', issuer: 'bions-api', audience: 'bions-app', subject: '1', jwtid: 'x', keyid: tokens.currentKeyId });
    expect(() => tokens.verifyAccessToken(forged)).toThrow(expect.objectContaining({ code: 'TOKEN_INVALID' }));
  });

  test('expired token -> TOKEN_EXPIRED', () => {
    const local = createFixedClock('2026-12-02T03:00:00.000Z');
    const t = createTokenService({ secret, issuer: 'bions-api', audience: 'bions-app', accessTtlSeconds: 900, clock: local });
    const { token } = t.signAccessToken({ userId: 1, sessionId: 1, role: 'CUSTOMER' });
    local.advance(16 * 60 * 1000);
    expect(() => t.verifyAccessToken(token)).toThrow(expect.objectContaining({ code: 'TOKEN_EXPIRED' }));
  });

  test.each([
    ['wrong audience', () => jwt.sign({ sid: 1, role: 'CUSTOMER' }, secret, { algorithm: 'HS256', issuer: 'bions-api', audience: 'other', subject: '1', jwtid: 'x' })],
    ['wrong issuer', () => jwt.sign({ sid: 1, role: 'CUSTOMER' }, secret, { algorithm: 'HS256', issuer: 'evil', audience: 'bions-app', subject: '1', jwtid: 'x' })],
    ['wrong secret', () => jwt.sign({ sid: 1, role: 'CUSTOMER' }, Buffer.alloc(32, 9), { algorithm: 'HS256', issuer: 'bions-api', audience: 'bions-app', subject: '1', jwtid: 'x' })],
    ['other algorithm', () => jwt.sign({ sid: 1, role: 'CUSTOMER' }, secret, { algorithm: 'HS512', issuer: 'bions-api', audience: 'bions-app', subject: '1', jwtid: 'x' })],
    ['unsigned (alg none)', () => `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from('{"sub":"1","sid":1,"role":"CUSTOMER"}').toString('base64url')}.`],
    ['bad claim types', () => jwt.sign({ sid: '1', role: 'ROOT' }, secret, { algorithm: 'HS256', issuer: 'bions-api', audience: 'bions-app', subject: '1', jwtid: 'x', expiresIn: 60 })],
  ])('%s -> TOKEN_INVALID', (_name, makeToken) => {
    expect(() => tokens.verifyAccessToken(makeToken())).toThrow(expect.objectContaining({ code: 'TOKEN_INVALID' }));
  });

  test('refresh tokens are random and stored as SHA-256', () => {
    const a = tokens.newRefreshToken();
    const b = tokens.newRefreshToken();
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokens.hashRefreshToken(a.token)).toBe(a.hash);
  });
});

describe('helpers', () => {
  test('readCookie', () => {
    const req = { headers: { cookie: 'a=1; bions_refresh=abc%2Bdef; b=2' } };
    expect(readCookie(req, 'bions_refresh')).toBe('abc+def');
    expect(readCookie({ headers: {} }, 'bions_refresh')).toBeNull();
  });

  test('logger hides secret fields at any depth', () => {
    expect(redact({ user: 'budi', password: 'x', nested: { refreshToken: 'y', ok: 1 }, list: [{ Authorization: 'z' }] })).toEqual({
      user: 'budi',
      password: '[REDACTED]',
      nested: { refreshToken: '[REDACTED]', ok: 1 },
      list: [{ Authorization: '[REDACTED]' }],
    });
    const secrets = { currentPassword: 1, newPassword: 1, deviceKey: 1, challengeId: 1, signInCode: 1, email: 1, idempotencyKey: 1 };
    expect(new Set(Object.values(redact(secrets)))).toEqual(new Set(['[REDACTED]']));
    expect(redact({ code: 'INVALID_CREDENTIALS' })).toEqual({ code: 'INVALID_CREDENTIALS' });
  });
});

describe('errors in the log', () => {
  /** What the log holds after this error reached the client. */
  function logged(error) {
    const lines = [];
    const res = { headersSent: false, setHeader() {}, status() { return this; }, json() { return this; } };
    errorHandler(createLogger({ write: (line) => lines.push(line) }))(error, { id: 'req-1' }, res, () => {});
    return lines.join('\n');
  }

  test('an Oracle error keeps its number, the constraint and the stack, never the values of the row', () => {
    const message = "ORA-00001: unique constraint (BIONS.UQ_BNS_APP_USERS_USERNAME) violated on table BIONS.BNS_APP_USERS columns (USERNAME)\nORA-03301: (ORA-00001 details) row with column values (USERNAME:'sim.budi') already exists\nHelp: https://docs.oracle.com/error-help/db/ora-00001/";
    const text = logged(Object.assign(new Error(message), { errorNum: 1, code: 'ORA-00001' }));
    expect(text).not.toContain('sim.budi');
    const line = JSON.parse(text);
    expect(line).toMatchObject({ event: 'request_failed', errorCode: 'ORA-00001', errorMessage: 'ORA-00001 UQ_BNS_APP_USERS_USERNAME' });
    expect(line.stack).toMatch(/^ORA-00001 UQ_BNS_APP_USERS_USERNAME\n\s+at /);
  });

  test('an uncertain commit says why', () => {
    const uncertain = Object.assign(new Error('Commit outcome requires reconciliation', { cause: Object.assign(new Error('NJS-500: connection closed'), { code: 'NJS-500' }) }), { code: 'OUTCOME_UNCONFIRMED' });
    expect(JSON.parse(logged(uncertain))).toMatchObject({ code: 'OUTCOME_UNCONFIRMED', causeCode: 'NJS-500', errorMessage: 'Commit outcome requires reconciliation' });
  });
});

describe('staff:create terms', () => {
  const now = new Date('2027-06-30T10:00:00.000Z');

  test('production needs an approval; DEV does not', () => {
    for (const approval of [undefined, '', '  ']) {
      expect(() => staffGrantTerms({ isProduction: true, approval, now })).toThrow(/--approval/);
    }
    expect(staffGrantTerms({ isProduction: true, approval: ' OPS-12 ', now })).toEqual({ approvalReference: 'OPS-12', expiresAt: null });
    expect(staffGrantTerms({ isProduction: false, now })).toEqual({ approvalReference: null, expiresAt: null });
    expect(() => staffGrantTerms({ isProduction: true, approval: 'x'.repeat(121), now })).toThrow(/120/);
  });

  test('--expires is the last day the roles work, in Jakarta', () => {
    const terms = (expires) => staffGrantTerms({ isProduction: false, expires, now });
    expect(terms('2027-06-30').expiresAt).toBe('2027-06-30T17:00:00.000Z'); // today still counts
    expect(() => terms('2027-06-29')).toThrow(/past/);
    for (const wrong of ['2027-02-30', '30-06-2027', '']) expect(() => terms(wrong)).toThrow(/as a date/);
  });
});
