import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from './appError.js';
import { createApiError, isOutcomeUncertain, normalizeError } from './errorNormalizer.js';
import { createHttpClient } from './httpClient.js';

// Regression tests for review finding M1. The rule (FE guide §12.3 step 9 and backend/docs/openapi.yaml, header
// Idempotency-Key): for a request that changes data, "timeout, lost connection, malformed success response,
// OUTCOME_UNCONFIRMED" and the two 409 codes that say "not final, send the same key again" are uncertain.

afterEach(() => {
  vi.useRealTimers();
});

const WRITES = ['POST', 'PUT', 'PATCH', 'DELETE'];
const READS = ['GET', 'HEAD'];

const UNCERTAIN_CODES = [
  ERROR_CODES.NETWORK_ERROR,
  ERROR_CODES.REQUEST_TIMEOUT,
  ERROR_CODES.REQUEST_ABORTED,
  ERROR_CODES.INVALID_RESPONSE,
  'OUTCOME_UNCONFIRMED',
  'REQUEST_IN_PROGRESS',
  'ORDER_STATUS_UNCERTAIN',
];

const envelope = (code, status) =>
  new Response(JSON.stringify({ error: { code, message: 'x', requestId: 'r-1' } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const html = (status) => new Response('<html><body>gateway</body></html>', { status, headers: { 'Content-Type': 'text/html' } });

async function failureOf(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the request to fail');
}

/** Run one request against a fetch that answers `respond()` once, and report the error and the fetch call count. */
async function run(method, respond, { body = { a: 1 } } = {}) {
  const fetchMock = vi.fn(async () => (typeof respond === 'function' ? respond() : respond));
  const client = createHttpClient({ baseUrl: '/api/v1', fetch: fetchMock, timeoutMs: 0 });
  const options = method === 'GET' || method === 'HEAD' ? undefined : { body };
  const error = await failureOf(client.request(method, '/orders', options));
  return { error, calls: fetchMock.mock.calls.length };
}

describe('isOutcomeUncertain: writes', () => {
  it.each(WRITES.flatMap((method) => UNCERTAIN_CODES.map((code) => [method, code])))('%s with %s is uncertain', (method, code) => {
    expect(isOutcomeUncertain({ code, method })).toBe(true);
  });

  it.each(['post', 'Put', 'patch', 'delete'])('the method name is not case sensitive (%s)', (method) => {
    expect(isOutcomeUncertain({ code: ERROR_CODES.NETWORK_ERROR, method })).toBe(true);
  });

  it.each(WRITES)('%s with 502 or 504 that can not be interpreted is uncertain', (method) => {
    for (const status of [502, 504]) {
      for (const code of [ERROR_CODES.NON_JSON_ERROR_RESPONSE, ERROR_CODES.INVALID_ERROR_RESPONSE, ERROR_CODES.HTTP_ERROR]) {
        expect(isOutcomeUncertain({ code, method, status })).toBe(true);
      }
    }
  });

  it.each(WRITES)('%s with a 502 or 504 that carries a real backend code follows that code', (method) => {
    expect(isOutcomeUncertain({ code: 'UPSTREAM_REJECTED', method, status: 502 })).toBe(false);
    expect(isOutcomeUncertain({ code: 'UPSTREAM_REJECTED', method, status: 504 })).toBe(false);
  });

  it.each(WRITES)('%s: ordinary HTTP errors are NOT uncertain', (method) => {
    const ordinary = [
      ['VALIDATION_FAILED', 400],
      ['UNAUTHORIZED', 401],
      ['FORBIDDEN', 403],
      ['NOT_FOUND', 404],
      ['INSUFFICIENT_BUYING_POWER', 409],
      ['IDEMPOTENCY_KEY_REUSED', 409],
      ['INTERNAL_ERROR', 500],
      ['DATABASE_BUSY', 503],
      ['SERVICE_UNAVAILABLE', 503],
      [ERROR_CODES.NON_JSON_ERROR_RESPONSE, 400],
      [ERROR_CODES.NON_JSON_ERROR_RESPONSE, 404],
      [ERROR_CODES.NON_JSON_ERROR_RESPONSE, 500],
      [ERROR_CODES.NON_JSON_ERROR_RESPONSE, 503],
      [ERROR_CODES.INVALID_ERROR_RESPONSE, 500],
      [ERROR_CODES.HTTP_ERROR, 400],
    ];
    for (const [code, status] of ordinary) {
      expect(isOutcomeUncertain({ code, method, status }), `${code} ${status}`).toBe(false);
    }
  });

  it('an uninterpretable gateway code without a status is not enough', () => {
    expect(isOutcomeUncertain({ code: ERROR_CODES.NON_JSON_ERROR_RESPONSE, method: 'POST', status: null })).toBe(false);
  });
});

describe('isOutcomeUncertain: reads and unsent requests', () => {
  it.each(READS.flatMap((method) => UNCERTAIN_CODES.map((code) => [method, code])))('%s with %s is never uncertain', (method, code) => {
    expect(isOutcomeUncertain({ code, method })).toBe(false);
  });

  it.each(READS)('%s with 502 or 504 is never uncertain', (method) => {
    expect(isOutcomeUncertain({ code: ERROR_CODES.NON_JSON_ERROR_RESPONSE, method, status: 502 })).toBe(false);
    expect(isOutcomeUncertain({ code: ERROR_CODES.NON_JSON_ERROR_RESPONSE, method, status: 504 })).toBe(false);
  });

  it.each([undefined, null, '', 'TRACE', 5])('an unknown method (%j) is never uncertain', (method) => {
    expect(isOutcomeUncertain({ code: ERROR_CODES.NETWORK_ERROR, method })).toBe(false);
  });

  it.each(WRITES.flatMap((method) => UNCERTAIN_CODES.map((code) => [method, code])))(
    '%s with %s that never left the client is not uncertain',
    (method, code) => {
      expect(isOutcomeUncertain({ code, method, sent: false })).toBe(false);
    },
  );
});

describe('createApiError and normalizeError use the rule', () => {
  const headers = new Headers();

  it('a backend answer that says "not final" is uncertain for a write', () => {
    for (const code of ['OUTCOME_UNCONFIRMED', 'REQUEST_IN_PROGRESS', 'ORDER_STATUS_UNCERTAIN']) {
      const status = code === 'OUTCOME_UNCONFIRMED' ? 503 : 409;
      const json = { error: { code, message: 'x' } };
      expect(createApiError({ status, headers, json, method: 'POST' }).outcomeUncertain, code).toBe(true);
      expect(createApiError({ status, headers, json, method: 'GET' }).outcomeUncertain, code).toBe(false);
    }
  });

  it('an explicit rejection stays certain', () => {
    for (const [status, code] of [[400, 'VALIDATION_FAILED'], [401, 'UNAUTHORIZED'], [403, 'FORBIDDEN'], [404, 'NOT_FOUND'], [409, 'INSUFFICIENT_BUYING_POWER']]) {
      const error = createApiError({ status, headers, json: { error: { code, message: 'x' } }, method: 'POST' });
      expect(error.outcomeUncertain, `${status} ${code}`).toBe(false);
    }
  });

  it('a proxy page with 502 or 504 is uncertain for a write and not for a read', () => {
    for (const status of [502, 504]) {
      expect(createApiError({ status, headers, json: undefined, method: 'POST' }).outcomeUncertain).toBe(true);
      expect(createApiError({ status, headers, json: undefined, method: 'DELETE' }).outcomeUncertain).toBe(true);
      expect(createApiError({ status, headers, json: undefined, method: 'GET' }).outcomeUncertain).toBe(false);
    }
  });

  it('JSON of another shape on 502 or 504 is uncertain; a plain 500 is not', () => {
    expect(createApiError({ status: 504, headers, json: { oops: true }, method: 'PUT' }).outcomeUncertain).toBe(true);
    expect(createApiError({ status: 500, headers, json: { oops: true }, method: 'PUT' }).outcomeUncertain).toBe(false);
    expect(createApiError({ status: 500, headers, json: undefined, method: 'PUT' }).outcomeUncertain).toBe(false);
  });

  it('a 502 with a usable backend envelope follows its code', () => {
    const error = createApiError({ status: 502, headers, json: { error: { code: 'UPSTREAM_REJECTED', message: 'x' } }, method: 'POST' });
    expect(error.outcomeUncertain).toBe(false);
  });

  it('normalizeError: a request that was not sent is not uncertain, whatever failed', () => {
    expect(normalizeError(new DOMException('a', 'AbortError'), { method: 'POST', sent: false }).outcomeUncertain).toBe(false);
    expect(normalizeError(new DOMException('t', 'TimeoutError'), { method: 'POST', sent: false }).outcomeUncertain).toBe(false);
    expect(normalizeError(new TypeError('Failed to fetch'), { method: 'POST', transport: true, sent: false }).outcomeUncertain).toBe(false);
  });

  it('normalizeError: sent requests are uncertain for every write method and for no read', () => {
    for (const method of WRITES) {
      expect(normalizeError(new TypeError('x'), { method, transport: true }).outcomeUncertain, method).toBe(true);
      expect(normalizeError(new DOMException('a', 'AbortError'), { method }).outcomeUncertain, method).toBe(true);
      expect(normalizeError(new DOMException('t', 'TimeoutError'), { method }).outcomeUncertain, method).toBe(true);
    }
    for (const method of READS) {
      expect(normalizeError(new TypeError('x'), { method, transport: true }).outcomeUncertain, method).toBe(false);
    }
  });
});

describe('through the HTTP client (and never more than one attempt)', () => {
  it.each(WRITES)('%s: a success status with an unreadable body is uncertain', async (method) => {
    const { error, calls } = await run(method, () => new Response('{"oops":', { status: 201, headers: { 'Content-Type': 'application/json' } }));
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, status: 201, outcomeUncertain: true });
    expect(calls).toBe(1);
  });

  it('a read with an unreadable success body is not uncertain', async () => {
    const { error } = await run('GET', () => new Response('{"oops":', { status: 200, headers: { 'Content-Type': 'application/json' } }));
    expect(error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: false });
  });

  it.each(WRITES)('%s: a lost connection is uncertain and is not retried', async (method) => {
    const { error, calls } = await run(method, () => {
      throw new TypeError('Failed to fetch');
    });
    expect(error).toMatchObject({ code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true });
    expect(calls).toBe(1);
  });

  it.each(WRITES)('%s: 502 and 504 proxy pages are uncertain and are not retried', async (method) => {
    for (const status of [502, 504]) {
      const { error, calls } = await run(method, () => html(status));
      expect(error, `${method} ${status}`).toMatchObject({ status, code: ERROR_CODES.NON_JSON_ERROR_RESPONSE, outcomeUncertain: true });
      expect(calls).toBe(1);
    }
  });

  it('a proxy page on a read is not uncertain', async () => {
    const { error } = await run('GET', () => html(504));
    expect(error.outcomeUncertain).toBe(false);
  });

  it.each(WRITES)('%s: 400, 401, 403, 404 and business rejections are certain', async (method) => {
    for (const [status, code] of [[400, 'VALIDATION_FAILED'], [401, 'UNAUTHORIZED'], [403, 'FORBIDDEN'], [404, 'NOT_FOUND'], [409, 'INSUFFICIENT_BUYING_POWER'], [500, 'INTERNAL_ERROR']]) {
      const { error, calls } = await run(method, () => envelope(code, status));
      expect(error, `${method} ${status}`).toMatchObject({ status, code, outcomeUncertain: false });
      expect(calls).toBe(1);
    }
  });

  it.each(WRITES)('%s: REQUEST_IN_PROGRESS, ORDER_STATUS_UNCERTAIN and OUTCOME_UNCONFIRMED are uncertain and are not retried', async (method) => {
    for (const [status, code] of [[409, 'REQUEST_IN_PROGRESS'], [409, 'ORDER_STATUS_UNCERTAIN'], [503, 'OUTCOME_UNCONFIRMED']]) {
      const { error, calls } = await run(method, () => envelope(code, status));
      expect(error, `${method} ${code}`).toMatchObject({ status, code, outcomeUncertain: true });
      expect(calls).toBe(1);
    }
  });

  it('the same backend codes on a read are not uncertain', async () => {
    for (const [status, code] of [[409, 'REQUEST_IN_PROGRESS'], [503, 'OUTCOME_UNCONFIRMED']]) {
      const { error } = await run('GET', () => envelope(code, status));
      expect(error.outcomeUncertain, code).toBe(false);
    }
  });

  it.each(WRITES)('%s: aborting after the request was sent is uncertain', async (method) => {
    const fetchMock = vi.fn((_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))));
    const client = createHttpClient({ baseUrl: '/api/v1', fetch: fetchMock, timeoutMs: 0 });
    const controller = new AbortController();
    const pending = failureOf(client.request(method, '/orders', { body: { a: 1 }, signal: controller.signal }));
    controller.abort();
    const error = await pending;
    expect(error).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(WRITES)('%s: aborting before anything was sent is NOT uncertain and nothing is sent', async (method) => {
    const fetchMock = vi.fn(async () => envelope('X', 200));
    const client = createHttpClient({ baseUrl: '/api/v1', fetch: fetchMock });
    const controller = new AbortController();
    controller.abort();
    const error = await failureOf(client.request(method, '/orders', { body: { a: 1 }, signal: controller.signal }));
    expect(error).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(WRITES)('%s: a timeout is uncertain and is not retried', async (method) => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))));
    const client = createHttpClient({ baseUrl: '/api/v1', fetch: fetchMock });
    const pending = failureOf(client.request(method, '/orders', { body: { a: 1 } }));
    await vi.advanceTimersByTimeAsync(30_000);
    const error = await pending;
    expect(error).toMatchObject({ code: ERROR_CODES.REQUEST_TIMEOUT, outcomeUncertain: true });
    await vi.advanceTimersByTimeAsync(120_000); // nothing is retried later either
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the Idempotency-Key header untouched, so a later retry by the caller can reuse the same key', async () => {
    const fetchMock = vi.fn(async () => envelope('OUTCOME_UNCONFIRMED', 503));
    const client = createHttpClient({ baseUrl: '/api/v1', fetch: fetchMock, timeoutMs: 0 });
    const key = '3f2a8c1e-5b7d-4e9a-8c2f-1a2b3c4d5e6f';
    await failureOf(client.post('/orders', { a: 1 }, { headers: { 'Idempotency-Key': key } }));
    await failureOf(client.post('/orders', { a: 1 }, { headers: { 'Idempotency-Key': key } }));
    expect(fetchMock.mock.calls.map(([, init]) => init.headers.get('Idempotency-Key'))).toEqual([key, key]);
  });
});
