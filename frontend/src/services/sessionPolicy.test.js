import { describe, expect, it } from 'vitest';
import { AppError } from './appError.js';
import { refreshHoldKind, sessionEndReason } from './sessionPolicy.js';

const refresh = { operation: 'refresh', generation: 1 };
const request = { operation: 'request', generation: 1, method: 'GET', usesSessionToken: true };
const error = (code, status = null, outcomeUncertain = false) => new AppError('test error', { code, status, outcomeUncertain });

describe('session failure policy', () => {
  it.each(['REFRESH_TOKEN_INVALID', 'REFRESH_TOKEN_REUSED', 'SESSION_EXPIRED', 'SESSION_ENDED', 'TOKEN_INVALID', 'AUTH_REQUIRED', 'TOKEN_EXPIRED'])(
    'terminates refresh recovery after a 401 %s', (code) => expect(sessionEndReason(error(code, 401), refresh)).toBe(code),
  );

  it.each(['REFRESH_USER_MISMATCH', 'SESSION_EXPIRED', 'REFRESH_LOCK_UNAVAILABLE', 'REFRESH_SIGN_OUT_PENDING'])(
    'terminates refresh recovery for locally detected %s', (code) => expect(sessionEndReason(error(code), refresh)).toBe(code),
  );

  it.each(['SESSION_EXPIRED', 'SESSION_ENDED', 'TOKEN_INVALID', 'AUTH_REQUIRED'])(
    'terminates only an app-token request for %s', (code) => {
      expect(sessionEndReason(error(code, 401), request)).toBe(code);
      expect(sessionEndReason(error(code, 401), { ...request, usesSessionToken: false })).toBeNull();
      expect(sessionEndReason(error(code, 401), { ...request, callerSetAuthorization: true })).toBeNull();
    },
  );

  it('terminates for TOKEN_EXPIRED only after the verified refresh and replay', () => {
    const expired = error('TOKEN_EXPIRED', 401);
    expect(sessionEndReason(expired, request)).toBeNull();
    expect(sessionEndReason(expired, { ...request, replayed: true })).toBeNull();
    expect(sessionEndReason(expired, { ...request, afterRefresh: true })).toBeNull();
    expect(sessionEndReason(expired, { ...request, afterRefresh: true, replayed: true })).toBe('TOKEN_EXPIRED');
    expect(sessionEndReason(expired, { ...request, method: 'POST', afterRefresh: true, replayed: true })).toBeNull();
    expect(sessionEndReason(error('TOKEN_EXPIRED'), refresh)).toBeNull(); // locally expired pending R4 token
  });

  it.each([
    error('FORBIDDEN', 403), error('AUTH_REQUIRED', 403), error('NON_JSON_ERROR_RESPONSE', 403), error('HTTP_ERROR', 403), error('INTERNAL_ERROR', 500),
    error('SERVICE_UNAVAILABLE', 503), error('REFRESH_TOKEN_INVALID', 503),
    error('NETWORK_ERROR'), error('REQUEST_TIMEOUT'), error('REQUEST_ABORTED'),
    error('VERIFICATION_DEFERRED'), error('VERIFICATION_EXHAUSTED', 503),
    error('OUTCOME_UNCONFIRMED', 503, true), error('SESSION_ENDED', 401, true),
  ])('does not terminate on $code ($status)', (failure) => {
    expect(sessionEndReason(failure, refresh)).toBeNull();
    expect(sessionEndReason(failure, request)).toBeNull();
  });

  it('excludes sign-out, public calls and failures with no generation from automatic termination', () => {
    expect(sessionEndReason(error('REFRESH_LOCK_UNAVAILABLE'), { ...refresh, operation: 'signOut' })).toBeNull();
    expect(sessionEndReason(error('REFRESH_TOKEN_INVALID', 401), { ...refresh, operation: 'public' })).toBeNull();
    expect(sessionEndReason(error('TOKEN_INVALID', 401), { ...request, generation: null })).toBeNull();
  });

  it.each([
    [error('SERVICE_UNAVAILABLE', 503), 'service'], [error('INTERNAL_ERROR', 500), 'service'],
    [error('OUTCOME_UNCONFIRMED', 503), 'uncertain'], [error('INVALID_RESPONSE'), 'uncertain'],
    [error('NETWORK_ERROR', null, true), 'uncertain'], [error('REQUEST_TIMEOUT', null, true), 'uncertain'],
    [error('REQUEST_ABORTED'), null], [error('FORBIDDEN', 403), null],
  ])('selects POST hold for $code', (failure, expected) => {
    expect(refreshHoldKind(failure)).toBe(expected);
  });
});

describe('marker gate of an active refresh (Batch 8g-3b)', () => {
  it('REFRESH_SIGN_OUT_PENDING ends the session only as a local, pre-dispatch refresh failure', () => {
    expect(sessionEndReason(error('REFRESH_SIGN_OUT_PENDING'), refresh)).toBe('REFRESH_SIGN_OUT_PENDING');
    expect(sessionEndReason(error('REFRESH_SIGN_OUT_PENDING'), { ...refresh, operation: 'request', usesSessionToken: true })).toBeNull();
    expect(sessionEndReason(error('REFRESH_SIGN_OUT_PENDING'), { ...refresh, operation: 'signOut' })).toBeNull();
    expect(sessionEndReason(error('REFRESH_SIGN_OUT_PENDING', 401), refresh)).toBeNull(); // a server answer is never this code
    expect(sessionEndReason(error('REFRESH_SIGN_OUT_PENDING', null, true), refresh)).toBeNull();
  });

  it('REFRESH_MARKER_UNAVAILABLE (storage can not be read) is a temporary failure: it never ends the session', () => {
    expect(sessionEndReason(error('REFRESH_MARKER_UNAVAILABLE'), refresh)).toBeNull();
    expect(sessionEndReason(error('REFRESH_MARKER_UNAVAILABLE'), { ...refresh, operation: 'request', usesSessionToken: true })).toBeNull();
  });

  it('neither code is a refresh hold (nothing was sent, so there is no uncertain outcome to remember)', () => {
    expect(refreshHoldKind(error('REFRESH_SIGN_OUT_PENDING'))).toBeNull();
    expect(refreshHoldKind(error('REFRESH_MARKER_UNAVAILABLE'))).toBeNull();
  });
});
