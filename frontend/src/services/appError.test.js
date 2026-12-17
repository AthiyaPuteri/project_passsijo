import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODES, emptyDetails, isAbortError } from './appError.js';

describe('AppError', () => {
  it('is a real Error with the name AppError', () => {
    const error = new AppError('Gagal');
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(AppError);
    expect(error.name).toBe('AppError');
    expect(error.message).toBe('Gagal');
    expect(error.stack).toContain('Gagal');
  });

  it('has safe defaults', () => {
    const error = new AppError('Gagal');
    expect(error.status).toBeNull();
    expect(error.code).toBe(ERROR_CODES.UNKNOWN_ERROR);
    expect(error.details).toEqual({ kind: 'none', fieldErrors: [], values: {} });
    expect(error.requestId).toBeNull();
    expect(error.retryAfterSeconds).toBeNull();
    expect(error.outcomeUncertain).toBe(false);
    expect(error.cause).toBeUndefined();
  });

  it('keeps everything it is given', () => {
    const cause = new TypeError('Failed to fetch');
    const details = { kind: 'array', fieldErrors: [{ location: 'body', field: 'quantity', issue: 'INVALID', message: 'x' }], values: {} };
    const error = new AppError('Periksa data', {
      status: 400,
      code: 'VALIDATION_FAILED',
      details,
      requestId: 'req-1',
      retryAfterSeconds: 10,
      outcomeUncertain: true,
      cause,
    });
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_FAILED', requestId: 'req-1', retryAfterSeconds: 10, outcomeUncertain: true });
    expect(error.details).toBe(details);
    expect(error.cause).toBe(cause);
  });

  it('each error gets its own details object (no shared mutable default)', () => {
    const a = new AppError('a');
    const b = new AppError('b');
    a.details.values.x = 1;
    expect(b.details.values).toEqual({});
    expect(emptyDetails()).toEqual({ kind: 'none', fieldErrors: [], values: {} });
  });

  it('exposes stable frontend codes that cannot be changed at runtime', () => {
    expect(Object.isFrozen(ERROR_CODES)).toBe(true);
    expect(ERROR_CODES.NETWORK_ERROR).toBe('NETWORK_ERROR');
    expect(ERROR_CODES.REQUEST_ABORTED).toBe('REQUEST_ABORTED');
  });
});

describe('isAbortError', () => {
  it('recognises an aborted request as AppError and as the raw AbortError', () => {
    expect(isAbortError(new AppError('x', { code: ERROR_CODES.REQUEST_ABORTED }))).toBe(true);
    expect(isAbortError(new DOMException('aborted', 'AbortError'))).toBe(true);
  });

  it('does not confuse other failures with an abort', () => {
    expect(isAbortError(new AppError('x', { code: ERROR_CODES.NETWORK_ERROR }))).toBe(false);
    expect(isAbortError(new AppError('x', { code: ERROR_CODES.REQUEST_TIMEOUT }))).toBe(false);
    expect(isAbortError(new DOMException('timeout', 'TimeoutError'))).toBe(false);
    expect(isAbortError(new TypeError('Failed to fetch'))).toBe(false);
    expect(isAbortError(null)).toBe(false);
    expect(isAbortError(undefined)).toBe(false);
    expect(isAbortError('AbortError')).toBe(false);
  });
});
