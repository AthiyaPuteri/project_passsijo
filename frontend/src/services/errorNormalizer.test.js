import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODES } from './appError.js';
import { cleanRequestId, createApiError, defaultMessageForStatus, normalizeDetails, normalizeError } from './errorNormalizer.js';

const headers = (values = {}) => new Headers(values);

describe('normalizeDetails', () => {
  it('reads the array form of the OpenAPI schema', () => {
    const details = normalizeDetails([{ location: 'body', field: 'quantity', issue: 'INVALID_LOT_MULTIPLE', message: 'Harus kelipatan lot' }]);
    expect(details).toEqual({
      kind: 'array',
      fieldErrors: [{ location: 'body', field: 'quantity', issue: 'INVALID_LOT_MULTIPLE', message: 'Harus kelipatan lot' }],
      values: {},
    });
  });

  it('reads the object form of the backend guide', () => {
    expect(normalizeDetails({ required: '5007500.00', available: '4200000.00' })).toEqual({
      kind: 'object',
      fieldErrors: [],
      values: { required: '5007500.00', available: '4200000.00' },
    });
  });

  it.each([undefined, null])('%j means no details', (raw) => {
    expect(normalizeDetails(raw)).toEqual({ kind: 'none', fieldErrors: [], values: {} });
  });

  it('an empty array and an empty object are valid and empty', () => {
    expect(normalizeDetails([])).toEqual({ kind: 'array', fieldErrors: [], values: {} });
    expect(normalizeDetails({})).toEqual({ kind: 'object', fieldErrors: [], values: {} });
  });

  it.each(['oops', 42, true, () => 1])('an unexpected type (%j) is "unknown" and keeps nothing', (raw) => {
    expect(normalizeDetails(raw)).toEqual({ kind: 'unknown', fieldErrors: [], values: {} });
  });

  it('fills missing keys of a field error with null so the shape is always the same', () => {
    expect(normalizeDetails([{ field: 'price' }]).fieldErrors).toEqual([
      { location: null, field: 'price', issue: null, message: null },
    ]);
    expect(normalizeDetails([{ field: null, issue: 'REQUIRED' }]).fieldErrors[0]).toEqual({
      location: null,
      field: null,
      issue: 'REQUIRED',
      message: null,
    });
  });

  it('turns a plain string entry into a message and skips entries it can not use', () => {
    const details = normalizeDetails(['Harga tidak valid', 7, null, undefined, [], {}, { unrelated: true }, { field: 'ok' }]);
    expect(details.fieldErrors).toEqual([
      { location: null, field: null, issue: null, message: 'Harga tidak valid' },
      { location: null, field: 'ok', issue: null, message: null },
    ]);
  });

  it('ignores unknown keys of an entry instead of copying them', () => {
    const [entry] = normalizeDetails([{ field: 'a', issue: 'X', secret: 'token', stack: 'Error at ...' }]).fieldErrors;
    expect(Object.keys(entry).sort()).toEqual(['field', 'issue', 'location', 'message']);
    expect(JSON.stringify(entry)).not.toContain('token');
  });

  it('keeps the figures that explain an issue (numbers, or text that is a number), and no other text', () => {
    const [entry] = normalizeDetails([{ field: 'limitPrice', issue: 'PRICE_OUTSIDE_LIMIT', lowerLimit: '4320.00', upperLimit: '6475.00', lotSize: 100, note: 'server text', nested: { a: 1 } }]).fieldErrors;
    expect(entry.values).toEqual({ lowerLimit: '4320.00', upperLimit: '6475.00', lotSize: 100 });
  });

  it('keeps only primitive values of the object form (nested data is dropped)', () => {
    const details = normalizeDetails({
      required: '10.00',
      count: 3,
      ok: false,
      none: null,
      nested: { a: 1 },
      list: [1, 2],
      fn: () => 1,
      nan: Number.NaN,
      inf: Number.POSITIVE_INFINITY,
      undef: undefined,
    });
    expect(details.values).toEqual({ required: '10.00', count: 3, ok: false, none: null });
  });

  it('does not let a hostile key reach the prototype', () => {
    const details = normalizeDetails(JSON.parse('{"__proto__": {"polluted": true}, "constructor": "x", "safe": "yes"}'));
    expect(details.values).toEqual({ safe: 'yes' });
    expect({}.polluted).toBeUndefined();
  });

  it('cuts long text and removes control characters', () => {
    const [entry] = normalizeDetails([{ message: `${'x'.repeat(1000)}`, field: 'a\u0000b\nc' }]).fieldErrors;
    expect(entry.message).toHaveLength(300);
    expect(entry.field).toBe('a b c');
  });

  it('limits the number of entries', () => {
    const many = Array.from({ length: 200 }, (_, index) => ({ field: `f${index}` }));
    expect(normalizeDetails(many).fieldErrors).toHaveLength(50);
    const object = Object.fromEntries(Array.from({ length: 200 }, (_, index) => [`k${index}`, index]));
    expect(Object.keys(normalizeDetails(object).values)).toHaveLength(50);
  });

  it('does not modify its input', () => {
    const raw = [{ field: 'a', message: ' padded ' }];
    const copy = JSON.parse(JSON.stringify(raw));
    normalizeDetails(raw);
    expect(raw).toEqual(copy);
  });
});

describe('cleanRequestId', () => {
  it.each(['server-generated-uuid', 'req-7f8c2a', '3f2a8c1e-5b7d-4e9a-8c2f-1a2b3c4d5e6f', ' req-1 '])('accepts %j', (value) => {
    expect(cleanRequestId(value)).toBe(value.trim());
  });

  it.each([undefined, null, '', '   ', 42, '<script>alert(1)</script>', 'a b', 'x'.repeat(101), 'req/1'])('rejects %j', (value) => {
    expect(cleanRequestId(value)).toBeNull();
  });
});

describe('createApiError: the backend error envelope', () => {
  it('reads code, message, requestId and array details', () => {
    const error = createApiError({
      status: 400,
      headers: headers(),
      json: {
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Please check the highlighted fields.',
          details: [{ field: 'quantity', issue: 'INVALID_LOT_MULTIPLE' }],
          requestId: 'server-generated-uuid',
        },
      },
    });
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: 'Please check the highlighted fields.',
      requestId: 'server-generated-uuid',
      retryAfterSeconds: null,
      outcomeUncertain: false,
    });
    expect(error.details.kind).toBe('array');
    expect(error.details.fieldErrors[0]).toMatchObject({ field: 'quantity', issue: 'INVALID_LOT_MULTIPLE' });
  });

  it('reads object details (INSUFFICIENT_BUYING_POWER example)', () => {
    const error = createApiError({
      status: 409,
      headers: headers(),
      json: {
        error: {
          code: 'INSUFFICIENT_BUYING_POWER',
          message: 'The available virtual cash is insufficient for this order.',
          details: { required: '5007500.00', available: '4200000.00' },
          requestId: 'req-7f8c2a',
        },
      },
    });
    expect(error.code).toBe('INSUFFICIENT_BUYING_POWER');
    expect(error.details).toEqual({ kind: 'object', fieldErrors: [], values: { required: '5007500.00', available: '4200000.00' } });
  });

  it('an envelope without details gives empty details', () => {
    const error = createApiError({ status: 404, headers: headers(), json: { error: { code: 'NOT_FOUND', message: 'Not found', requestId: 'r1' } } });
    expect(error.details).toEqual({ kind: 'none', fieldErrors: [], values: {} });
  });

  it('falls back to a safe message when the envelope has none', () => {
    const error = createApiError({ status: 403, headers: headers(), json: { error: { code: 'FORBIDDEN' } } });
    expect(error.message).toBe(defaultMessageForStatus(403));
  });

  it('uses the X-Request-Id header when the body has no (valid) request id', () => {
    const error = createApiError({ status: 500, headers: headers({ 'X-Request-Id': 'hdr-123' }), json: { error: { code: 'INTERNAL_ERROR', message: 'x', requestId: '<bad id>' } } });
    expect(error.requestId).toBe('hdr-123');
  });

  it('prefers the request id of the body over the header', () => {
    const error = createApiError({ status: 500, headers: headers({ 'X-Request-Id': 'hdr-123' }), json: { error: { code: 'X_ERROR', message: 'x', requestId: 'body-456' } } });
    expect(error.requestId).toBe('body-456');
  });

  it.each(['lowercase', 'HAS SPACE', '1STARTS_WITH_DIGIT', '', 42, null, 'A'.repeat(80)])('a malformed code %j becomes HTTP_ERROR', (code) => {
    const error = createApiError({ status: 400, headers: headers(), json: { error: { code, message: 'x' } } });
    expect(error.code).toBe(ERROR_CODES.HTTP_ERROR);
  });

  it('cleans a server message that is too long or has control characters', () => {
    const error = createApiError({ status: 400, headers: headers(), json: { error: { code: 'X_ERROR', message: `Hi\u0000there ${'y'.repeat(900)}` } } });
    expect(error.message.startsWith('Hi there')).toBe(true);
    expect(error.message.length).toBeLessThanOrEqual(300);
  });

  it('works without a headers object', () => {
    const error = createApiError({ status: 400, json: { error: { code: 'X_ERROR', message: 'm' } } });
    expect(error.requestId).toBeNull();
    expect(error.retryAfterSeconds).toBeNull();
  });
});

describe('createApiError: bodies that are not the envelope', () => {
  it('a non-JSON body (proxy page, text, empty) is a safe generic failure', () => {
    const error = createApiError({ status: 502, headers: headers({ 'X-Request-Id': 'gw-1' }), json: undefined });
    expect(error.code).toBe(ERROR_CODES.NON_JSON_ERROR_RESPONSE);
    expect(error.status).toBe(502);
    expect(error.message).toBe(defaultMessageForStatus(502));
    expect(error.details.kind).toBe('none');
    expect(error.requestId).toBe('gw-1');
  });

  it.each([[[]], [['a']], ['text'], [42], [{}], [{ message: 'nope' }], [{ error: 'a string' }], [{ error: ['x'] }], [{ error: null }]])(
    'JSON of another shape (%j) is INVALID_ERROR_RESPONSE and its content is not used',
    (json) => {
      const error = createApiError({ status: 500, headers: headers(), json });
      expect(error.code).toBe(ERROR_CODES.INVALID_ERROR_RESPONSE);
      expect(error.message).toBe(defaultMessageForStatus(500));
      expect(error.details).toEqual({ kind: 'none', fieldErrors: [], values: {} });
    },
  );
});

describe('createApiError: Retry-After and uncertain outcomes', () => {
  it('reads Retry-After in seconds (429 and 503)', () => {
    const tooMany = createApiError({ status: 429, headers: headers({ 'Retry-After': '30' }), json: { error: { code: 'RATE_LIMITED', message: 'slow down' } } });
    expect(tooMany.retryAfterSeconds).toBe(30);
    const busy = createApiError({ status: 503, headers: headers({ 'Retry-After': '2' }), json: { error: { code: 'DATABASE_BUSY', message: 'busy' } } });
    expect(busy.retryAfterSeconds).toBe(2);
  });

  it('reads Retry-After as an HTTP date', () => {
    const now = Date.UTC(2026, 11, 10, 7, 0, 0);
    const error = createApiError({
      status: 503,
      headers: headers({ 'Retry-After': 'Thu, 10 Dec 2026 07:00:45 GMT' }),
      json: { error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } },
      now,
    });
    expect(error.retryAfterSeconds).toBe(45);
  });

  it('an invalid Retry-After is null and does not break the error', () => {
    const error = createApiError({ status: 429, headers: headers({ 'Retry-After': 'soon' }), json: undefined });
    expect(error.retryAfterSeconds).toBeNull();
    expect(error.status).toBe(429);
  });

  it('OUTCOME_UNCONFIRMED is an uncertain outcome for a write, never for a read', () => {
    const json = { error: { code: 'OUTCOME_UNCONFIRMED', message: 'x' } };
    expect(createApiError({ status: 503, headers: headers(), json, method: 'POST' }).outcomeUncertain).toBe(true);
    expect(createApiError({ status: 503, headers: headers(), json, method: 'GET' }).outcomeUncertain).toBe(false);
  });

  it('an ordinary rejection is not uncertain, even for a POST', () => {
    const error = createApiError({ status: 409, headers: headers(), json: { error: { code: 'INSUFFICIENT_BUYING_POWER', message: 'x' } }, method: 'POST' });
    expect(error.outcomeUncertain).toBe(false);
  });
});

describe('normalizeError', () => {
  it('returns an AppError unchanged (same instance)', () => {
    const original = new AppError('x', { code: 'X_ERROR' });
    expect(normalizeError(original)).toBe(original);
  });

  it('turns an AbortError into REQUEST_ABORTED and keeps the cause', () => {
    const cause = new DOMException('aborted', 'AbortError');
    const error = normalizeError(cause);
    expect(error.code).toBe(ERROR_CODES.REQUEST_ABORTED);
    expect(error.status).toBeNull();
    expect(error.cause).toBe(cause);
  });

  it('turns a TimeoutError into REQUEST_TIMEOUT, which is not an abort', () => {
    const error = normalizeError(new DOMException('timed out', 'TimeoutError'));
    expect(error.code).toBe(ERROR_CODES.REQUEST_TIMEOUT);
  });

  it('a TypeError from fetch is a network error', () => {
    const cause = new TypeError('Failed to fetch');
    const error = normalizeError(cause, { transport: true });
    expect(error.code).toBe(ERROR_CODES.NETWORK_ERROR);
    expect(error.status).toBeNull();
    expect(error.cause).toBe(cause);
    expect(error.message).not.toContain('Failed to fetch');
  });

  it('a TypeError elsewhere is NOT mistaken for a network error (it is a bug)', () => {
    const error = normalizeError(new TypeError('x is not a function'));
    expect(error.code).toBe(ERROR_CODES.UNKNOWN_ERROR);
  });

  it('a plain Error becomes UNKNOWN_ERROR with a safe message and the original as cause', () => {
    const cause = new Error('secret internal detail');
    const error = normalizeError(cause);
    expect(error.code).toBe(ERROR_CODES.UNKNOWN_ERROR);
    expect(error.message).not.toContain('secret');
    expect(error.cause).toBe(cause);
  });

  it.each(['a string', 42, null, undefined, { weird: true }])('anything thrown (%j) still gives an AppError', (thrown) => {
    const error = normalizeError(thrown);
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe(ERROR_CODES.UNKNOWN_ERROR);
    expect(error.cause).toBe(thrown);
  });

  it('a network failure of a write is an uncertain outcome; of a read it is not', () => {
    const failure = new TypeError('Failed to fetch');
    expect(normalizeError(failure, { transport: true, method: 'POST' }).outcomeUncertain).toBe(true);
    expect(normalizeError(failure, { transport: true, method: 'DELETE' }).outcomeUncertain).toBe(true);
    expect(normalizeError(failure, { transport: true, method: 'GET' }).outcomeUncertain).toBe(false);
  });

  it('an abort or timeout of a write is an uncertain outcome too', () => {
    expect(normalizeError(new DOMException('a', 'AbortError'), { method: 'PUT' }).outcomeUncertain).toBe(true);
    expect(normalizeError(new DOMException('t', 'TimeoutError'), { method: 'PATCH' }).outcomeUncertain).toBe(true);
    expect(normalizeError(new DOMException('a', 'AbortError'), { method: 'GET' }).outcomeUncertain).toBe(false);
  });
});

describe('defaultMessageForStatus', () => {
  it('has a safe Indonesian message for the statuses of the FE guide table', () => {
    for (const status of [400, 401, 403, 404, 409, 413, 415, 429, 500, 503]) {
      expect(defaultMessageForStatus(status).length).toBeGreaterThan(10);
    }
  });

  it('other 5xx use the server message, other statuses a neutral one', () => {
    expect(defaultMessageForStatus(502)).toBe(defaultMessageForStatus(500));
    expect(defaultMessageForStatus(418)).toBe('Permintaan gagal.');
  });
});
