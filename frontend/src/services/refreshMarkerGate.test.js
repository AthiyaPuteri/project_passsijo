import { describe, expect, it, vi } from 'vitest';
import { AppError } from './appError.js';
import { createRefreshMarkerGate, REFRESH_MARKER_UNAVAILABLE, REFRESH_SIGN_OUT_PENDING } from './refreshMarkerGate.js';

const gateFor = (result) => {
  const readMarker = vi.fn(() => result);
  return { gate: createRefreshMarkerGate(readMarker), readMarker };
};
const failureOf = (gate) => {
  try {
    gate();
  } catch (error) {
    return error;
  }
  return null;
};

describe('the sign-out marker gate of an active refresh', () => {
  it('absent: the refresh may go on, and nothing else happens', () => {
    const { gate, readMarker } = gateFor({ status: 'absent', allowsAutomaticRecovery: true });
    expect(gate()).toBeUndefined();
    expect(readMarker).toHaveBeenCalledTimes(1);
  });

  it.each(['valid', 'stale', 'malformed'])('%s: stops the refresh with a local, pre-dispatch error (no request was sent)', (status) => {
    const { gate } = gateFor({ status, allowsAutomaticRecovery: false });
    const error = failureOf(gate);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: REFRESH_SIGN_OUT_PENDING, status: null, outcomeUncertain: false });
  });

  it.each([
    ['unavailable with a reason', { status: 'unavailable', reason: 'STORAGE_UNAVAILABLE' }],
    ['unavailable (SecurityError)', { status: 'unavailable', reason: 'SECURITY_ERROR' }],
    ['unavailable (quota)', { status: 'unavailable', reason: 'QUOTA_EXCEEDED' }],
    ['an unknown status', { status: 'something-new' }],
    ['no status', {}],
    ['null', null],
    ['undefined', undefined],
    ['a string', 'absent'],
  ])('%s: fails closed with a different error, never as "a sign-out is pending"', (_name, result) => {
    const error = failureOf(gateFor(result).gate);
    expect(error).toMatchObject({ code: REFRESH_MARKER_UNAVAILABLE, status: null, outcomeUncertain: false });
  });

  it('a reader that throws is unreadable storage, not a reason to refresh', () => {
    const gate = createRefreshMarkerGate(() => { throw new DOMException('blocked', 'SecurityError'); });
    expect(failureOf(gate)).toMatchObject({ code: REFRESH_MARKER_UNAVAILABLE });
  });

  it('reads the marker again at every call (it keeps nothing)', () => {
    const results = [{ status: 'valid' }, { status: 'absent' }];
    const readMarker = vi.fn(() => results.shift());
    const gate = createRefreshMarkerGate(readMarker);
    expect(failureOf(gate)).not.toBeNull();
    expect(failureOf(gate)).toBeNull();
    expect(readMarker).toHaveBeenCalledTimes(2);
  });

  it('error text names no token, cookie, server, or claim about another tab', () => {
    for (const status of ['valid', 'unavailable']) {
      const { message } = failureOf(gateFor({ status }).gate);
      expect(message).not.toMatch(/token|cookie|tab|revok|logged out everywhere/i);
    }
  });

  it('needs a reader', () => {
    expect(() => createRefreshMarkerGate()).toThrow(TypeError);
  });
});
