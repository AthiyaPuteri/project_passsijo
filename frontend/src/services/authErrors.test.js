import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODES } from './appError.js';
import { REFRESHABLE_CODES, REFRESH_LOCK_UNAVAILABLE_CODE, SESSION_END_CODES, describeAuthError, restartsLogin } from './authErrors.js';
import { REFRESH_LOCK_UNAVAILABLE } from './refreshLock.js';

const error = (status, code, extra = {}) => new AppError('The server said something in English.', { status, code, requestId: 'req-7', ...extra });
const objectDetails = (values) => ({ kind: 'object', fieldErrors: [], values });

describe('describeAuthError: login and verification', () => {
  it.each([
    [401, 'INVALID_CREDENTIALS', 'invalidCredentials', 'Nama pengguna atau sandi tidak cocok.'],
    [403, 'DEVICE_REVOKED', 'deviceRevoked', 'Perangkat ini sudah dihapus dari akun Anda. Masuk lagi, dan kami akan meminta kode verifikasi.'],
    [403, 'VERIFICATION_UNAVAILABLE', 'verificationUnavailable', 'Akun ini belum punya alamat email untuk menerima kode. Hubungi Bantuan.'],
    [429, 'TOO_MANY_CODES', 'tooManyCodes', 'Terlalu banyak kode yang diminta. Coba lagi nanti.'],
    [429, 'TOO_MANY_REQUESTS', 'tooManyRequests', 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.'],
    [503, 'CODE_NOT_SENT', 'codeNotSent', 'Kode belum dapat dikirim ke email Anda. Masuk lagi untuk mencoba.'],
    [401, 'TOO_MANY_ATTEMPTS', 'tooManyAttempts', 'Terlalu banyak percobaan kode. Masuk lagi untuk meminta kode baru.'],
    [401, 'CODE_EXPIRED', 'codeExpired', 'Kode sudah kedaluwarsa. Masuk lagi untuk meminta kode baru.'],
    [401, 'CODE_CHALLENGE_ENDED', 'challengeEnded', 'Langkah verifikasi sudah berakhir. Masuk lagi untuk melanjutkan.'],
    [401, 'CODE_CHALLENGE_INVALID', 'challengeEnded', 'Langkah verifikasi sudah berakhir. Masuk lagi untuk melanjutkan.'],
  ])('%i %s -> %s', (status, code, kind, message) => {
    const info = describeAuthError(error(status, code));
    expect(info).toMatchObject({ kind, message, requestId: 'req-7' });
  });

  it('every wrong password looks the same: the same kind and text for any 401 INVALID_CREDENTIALS', () => {
    const a = describeAuthError(error(401, 'INVALID_CREDENTIALS'));
    const b = describeAuthError(error(401, 'INVALID_CREDENTIALS', { details: objectDetails({ attemptsLeft: 0, locked: true }) }));
    expect(b.kind).toBe(a.kind);
    expect(b.message).toBe(a.message);
    expect(b.attemptsLeft).toBeNull();
  });

  it('a wrong code carries the attempts left (from error.details.attemptsLeft)', () => {
    expect(describeAuthError(error(401, 'CODE_INVALID', { details: objectDetails({ attemptsLeft: 3 }) }))).toMatchObject({ kind: 'codeInvalid', attemptsLeft: 3, restartLogin: false });
    expect(describeAuthError(error(401, 'CODE_INVALID', { details: objectDetails({ attemptsLeft: 0 }) })).attemptsLeft).toBe(0);
  });

  it.each([[{ attemptsLeft: -1 }], [{ attemptsLeft: 1.5 }], [{ attemptsLeft: 'three' }], [{}]])('attempts left that are not a whole non-negative number are not trusted: %j', (values) => {
    expect(describeAuthError(error(401, 'CODE_INVALID', { details: objectDetails(values) })).attemptsLeft).toBeNull();
  });

  it('says which failures end the code screen (the user must start again with the password)', () => {
    for (const code of ['TOO_MANY_ATTEMPTS', 'CODE_EXPIRED', 'CODE_CHALLENGE_ENDED', 'CODE_CHALLENGE_INVALID', 'CODE_NOT_SENT']) {
      expect(restartsLogin(code), code).toBe(true);
      expect(describeAuthError(error(code === 'CODE_NOT_SENT' ? 503 : 401, code)).restartLogin, code).toBe(true);
    }
    expect(restartsLogin('CODE_INVALID')).toBe(false);
    expect(describeAuthError(error(401, 'INVALID_CREDENTIALS')).restartLogin).toBe(false);
  });

  it('a 429 carries Retry-After', () => {
    expect(describeAuthError(error(429, 'TOO_MANY_REQUESTS', { retryAfterSeconds: 900 }))).toMatchObject({ kind: 'tooManyRequests', retryAfterSeconds: 900 });
    expect(describeAuthError(error(429, 'TOO_MANY_REQUESTS')).retryAfterSeconds).toBeNull();
  });

  it('a 400 lists the body fields that were rejected, and only those', () => {
    const details = {
      kind: 'array',
      values: {},
      fieldErrors: [
        { location: 'body', field: 'username', issue: 'invalid_string', message: 'x' },
        { location: 'query', field: 'page', issue: 'x', message: 'y' },
        { location: 'body', field: 'password', issue: 'too_small', message: 'z' },
      ],
    };
    const info = describeAuthError(error(400, 'VALIDATION_FAILED', { details }));
    expect(info.kind).toBe('validation');
    expect(info.message).toBe('Periksa data yang dimasukkan.');
    expect(info.fieldErrors).toEqual([{ field: 'username', issue: 'invalid_string' }, { field: 'password', issue: 'too_small' }]);
  });
});

describe('describeAuthError: sessions and tokens', () => {
  it('only TOKEN_EXPIRED asks for a refresh', () => {
    expect([...REFRESHABLE_CODES]).toEqual(['TOKEN_EXPIRED']);
    expect(describeAuthError(error(401, 'TOKEN_EXPIRED'))).toMatchObject({ kind: 'tokenExpired', endsSession: false });
  });

  it.each(['TOKEN_INVALID', 'AUTH_REQUIRED', 'SESSION_ENDED', 'SESSION_EXPIRED', 'REFRESH_TOKEN_INVALID'])('%s ends the session', (code) => {
    expect(SESSION_END_CODES).toContain(code);
    expect(describeAuthError(error(401, code))).toMatchObject({ kind: 'sessionEnded', endsSession: true, message: 'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.' });
  });

  it('a reused refresh token ends the session with a safety notice', () => {
    expect(describeAuthError(error(401, 'REFRESH_TOKEN_REUSED'))).toMatchObject({ kind: 'sessionReused', endsSession: true, message: 'Demi keamanan, sesi Anda diakhiri. Masuk lagi untuk melanjutkan.' });
  });

  describe('REFRESH_LOCK_UNAVAILABLE (Batch 8c-3: fail closed, FE guide §9.3)', () => {
    const unavailable = () => new AppError('x', { code: REFRESH_LOCK_UNAVAILABLE });

    it('is the very code that refreshLock.js throws', () => {
      expect(REFRESH_LOCK_UNAVAILABLE_CODE).toBe(REFRESH_LOCK_UNAVAILABLE);
      expect(REFRESH_LOCK_UNAVAILABLE).toBe('REFRESH_LOCK_UNAVAILABLE');
    });

    it('is recognised: its own kind, a new sign-in is asked for, and the text is Indonesian', () => {
      expect(describeAuthError(unavailable())).toMatchObject({
        kind: 'refreshUnavailable',
        endsSession: true,
        restartLogin: false,
        message: 'Sesi tidak dapat diperbarui dengan aman di browser ini. Masuk lagi untuk melanjutkan.',
      });
    });

    it('is not mistaken for another failure: not unknown, not "token expired", not a reused token, not a network or timeout problem', () => {
      const { kind } = describeAuthError(unavailable());
      expect(['unknown', 'tokenExpired', 'sessionReused', 'sessionEnded', 'network', 'timeout', 'uncertain', 'aborted', 'unavailable']).not.toContain(kind);
      expect(REFRESHABLE_CODES).not.toContain(REFRESH_LOCK_UNAVAILABLE);
    });

    it('does not depend on a status (the failure never reached the server) and shows no technical text', () => {
      const info = describeAuthError(new AppError('Koordinasi antar-tab tidak tersedia', { code: REFRESH_LOCK_UNAVAILABLE, status: null }));
      expect(info.kind).toBe('refreshUnavailable');
      expect(info.message).not.toMatch(/lock|navigator|Koordinasi/i);
    });
  });

  it('"restartLogin" (a sign-in in progress) and "endsSession" (a session that existed) are never both true, for any known code', () => {
    const codes = [
      ...SESSION_END_CODES, ...REFRESHABLE_CODES, REFRESH_LOCK_UNAVAILABLE, 'CODE_NOT_SENT', 'TOO_MANY_ATTEMPTS', 'CODE_EXPIRED', 'CODE_CHALLENGE_ENDED',
      'CODE_CHALLENGE_INVALID', 'CODE_INVALID', 'INVALID_CREDENTIALS', 'DEVICE_REVOKED', 'ORIGIN_NOT_ALLOWED', 'INTERNAL_ERROR',
    ];
    for (const code of codes) {
      const info = describeAuthError(error(401, code));
      expect(info.restartLogin && info.endsSession, code).toBe(false);
    }
  });

  it('every failure of an established session that asks for a new sign-in says so with endsSession, and none of them with restartLogin', () => {
    for (const code of [...SESSION_END_CODES, 'REFRESH_TOKEN_REUSED', REFRESH_LOCK_UNAVAILABLE]) {
      expect(describeAuthError(error(401, code)), code).toMatchObject({ endsSession: true, restartLogin: false });
    }
  });

  it('a wrong origin is told apart from a sign-in problem', () => {
    expect(describeAuthError(error(403, 'ORIGIN_NOT_ALLOWED')).kind).toBe('originNotAllowed');
  });

  it.each([['STAFF_ONLY'], ['MFA_REQUIRED'], ['ROLE_REQUIRED']])('a 403 %s is "forbidden" and does not end the session (no login loop)', (code) => {
    expect(describeAuthError(error(403, code))).toMatchObject({ kind: 'forbidden', endsSession: false });
  });
});

describe('describeAuthError: transport and server trouble', () => {
  it('a cancelled request shows nothing', () => {
    expect(describeAuthError(error(null, ERROR_CODES.REQUEST_ABORTED))).toMatchObject({ kind: 'aborted', message: null });
  });

  it('a network failure and a timeout are told apart', () => {
    expect(describeAuthError(error(null, ERROR_CODES.NETWORK_ERROR)).kind).toBe('network');
    expect(describeAuthError(error(null, ERROR_CODES.REQUEST_TIMEOUT)).kind).toBe('timeout');
  });

  it('when a request that changes data may have been done, the text says the result is not certain', () => {
    expect(describeAuthError(error(null, ERROR_CODES.NETWORK_ERROR, { outcomeUncertain: true })).kind).toBe('uncertain');
    expect(describeAuthError(error(null, ERROR_CODES.REQUEST_TIMEOUT, { outcomeUncertain: true })).kind).toBe('uncertain');
  });

  it.each([[503, 'DATABASE_BUSY'], [503, 'SERVICE_UNAVAILABLE'], [500, 'INTERNAL_ERROR'], [502, 'HTTP_ERROR']])('%i %s is "unavailable"', (status, code) => {
    expect(describeAuthError(error(status, code, { retryAfterSeconds: 2 }))).toMatchObject({ kind: 'unavailable', retryAfterSeconds: 2 });
  });

  it('anything unexpected gets a safe general text', () => {
    expect(describeAuthError(error(418, 'TEAPOT')).kind).toBe('unknown');
    expect(describeAuthError(new TypeError('boom')).kind).toBe('unknown');
    expect(describeAuthError(null).kind).toBe('unknown');
    expect(describeAuthError('text').message).toBe('Terjadi kesalahan. Coba lagi.');
  });
});

describe('describeAuthError is safe to show', () => {
  it('never shows the server message or any English text from the error', () => {
    const codes = [
      [401, 'INVALID_CREDENTIALS'], [401, 'CODE_INVALID'], [403, 'DEVICE_REVOKED'], [429, 'TOO_MANY_REQUESTS'], [503, 'CODE_NOT_SENT'],
      [401, 'TOKEN_EXPIRED'], [401, 'REFRESH_TOKEN_REUSED'], [400, 'VALIDATION_FAILED'], [500, 'INTERNAL_ERROR'], [418, 'TEAPOT'],
    ];
    for (const [status, code] of codes) {
      const info = describeAuthError(error(status, code));
      expect(info.message, code).not.toMatch(/server said|English/);
    }
  });

  it('returns a frozen description', () => {
    expect(Object.isFrozen(describeAuthError(error(401, 'INVALID_CREDENTIALS')))).toBe(true);
  });
});


describe('ACCOUNT_NOT_ALLOWED (Batch 8e-3)', () => {
  it('has its own safe text, restarts nothing and ends no session', () => {
    const info = describeAuthError(new AppError('x', { code: 'ACCOUNT_NOT_ALLOWED', status: 403 }));
    expect(info).toMatchObject({ kind: 'accountNotAllowed', message: 'Akun ini tidak dapat membuka aplikasi web BIONS.', restartLogin: false, endsSession: false });
  });
});
