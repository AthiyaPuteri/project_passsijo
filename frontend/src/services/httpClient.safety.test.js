import { describe, expect, it, vi } from 'vitest';
import { ConfigError, normalizeApiBaseUrl, parseConfig } from '../config.js';
import { AppError, ERROR_CODES } from './appError.js';
import { buildRequestUrl, createHttpClient } from './httpClient.js';

// Regression tests for review findings m1 (encoded path traversal), m2 (invalid headers and options)
// and m3 (one set of base URL rules).

const BASE = '/api/v1';

function okFetch() {
  return vi.fn(async () => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
}

async function failureOf(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the call to fail');
}

function rejectedWithInvalidRequest(error) {
  expect(error).toBeInstanceOf(AppError);
  expect(error).not.toBeInstanceOf(TypeError);
  expect(error.code).toBe(ERROR_CODES.INVALID_REQUEST);
  expect(error.status).toBeNull();
}

describe('m1: encoded path traversal', () => {
  it.each([
    '/%2e%2e/admin',
    '/%2E%2E/admin',
    '/%2e%2E/admin',
    '/%2e/x',
    '/x/%2e',
    '/x/%2E/y',
    '/.%2e/x',
    '/%2e./x',
    '/orders/%2e%2e/%2e%2e/admin',
    '/orders%2fadmin',
    '/orders%2Fadmin',
    '/orders/%2f..%2fadmin',
    '/orders/..%2fadmin',
    '/a%5cb',
    '/a%5Cb',
    '/a/%5c..%5c/b',
    '/instruments/BBRI%2EJK',
  ])('rejects %s', (path) => {
    let error;
    try {
      buildRequestUrl(BASE, path);
    } catch (caught) {
      error = caught;
    }
    rejectedWithInvalidRequest(error);
    expect(error.message).toMatch(/%2e|encoded/i);
  });

  it('the encoded form really would have escaped the base (the reason for the rule)', () => {
    expect(new URL('/api/v1/%2e%2e/admin', 'http://app.test').pathname).toBe('/api/admin');
  });

  it.each([
    ['/orders/12', '/api/v1/orders/12'],
    ['/orders/%20x', '/api/v1/orders/%20x'],
    ['/orders/a%2db', '/api/v1/orders/a%2db'],
    ['/orders/%252e%252e', '/api/v1/orders/%252e%252e'], // a literal "%2e%2e" typed by a user, encoded once: harmless
    ['/orders/%E2%82%AC', '/api/v1/orders/%E2%82%AC'],
    ['/orders/a.b', '/api/v1/orders/a.b'],
  ])('still allows %s', (path, expected) => {
    const url = buildRequestUrl(BASE, path);
    expect(url).toBe(expected);
    expect(new URL(url, 'http://app.test').pathname.startsWith('/api/v1/')).toBe(true); // stays under the base
  });

  it('every allowed path stays under the base after the browser resolves it', () => {
    for (const path of ['/a', '/a/b', '/a/%20', '/a/b.c', '/a/%252e']) {
      const resolved = new URL(buildRequestUrl(BASE, path), 'http://app.test').pathname;
      expect(resolved.startsWith('/api/v1/')).toBe(true);
    }
  });

  it('a dynamic segment built with encodeURIComponent is safe for the characters the rule blocks', () => {
    expect(() => buildRequestUrl(BASE, `/orders/${encodeURIComponent('..')}`)).toThrow(AppError); // ".." stays ".."
    expect(() => buildRequestUrl(BASE, `/orders/${encodeURIComponent('a/b')}`)).toThrow(AppError); // "%2F"
    expect(buildRequestUrl(BASE, `/orders/${encodeURIComponent('%2e%2e')}`)).toBe('/api/v1/orders/%252e%252e');
  });

  it('values in the query string can not escape: the "%" is encoded', () => {
    expect(buildRequestUrl(BASE, '/x', { q: '%2e%2e/../' })).toBe('/api/v1/x?q=%252e%252e%2F..%2F');
  });

  it('is rejected through the client too, without calling fetch', async () => {
    const fetchMock = okFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    for (const path of ['/%2e%2e/admin', '/a%2Fb', '/a%5cb']) {
      rejectedWithInvalidRequest(await failureOf(client.get(path)));
      rejectedWithInvalidRequest(await failureOf(client.post(path, { a: 1 })));
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('the configured base can not contain encoded dots or separators either', () => {
    for (const base of ['/api/%2e%2e', '/api%2fv1', 'https://api.example.com/a%5cb', 'https://api.example.com/%2E%2E/x']) {
      expect(normalizeApiBaseUrl(base), base).toBeNull();
      expect(() => createHttpClient({ baseUrl: base }), base).toThrow(AppError);
    }
  });
});

describe('m2: invalid headers never leak a raw TypeError', () => {
  it.each([
    ['a header name with a space', { 'Bad Name': 'x' }],
    ['a header name with a colon', { 'Bad:Name': 'x' }],
    ['an empty header name', { '': 'x' }],
    ['a value with a line break', { 'X-A': 'a\nb' }],
    ['a value with a carriage return', { 'X-A': 'a\rb' }],
    ['an object value', { 'X-A': { a: 1 } }],
    ['an array value', { 'X-A': [1] }],
    ['a null value', { 'X-A': null }],
    ['an undefined value (a missing Idempotency-Key must not vanish)', { 'Idempotency-Key': undefined }],
    ['a boolean value', { 'X-A': true }],
    ['a NaN value', { 'X-A': Number.NaN }],
    ['an Infinity value', { 'X-A': Number.POSITIVE_INFINITY }],
    ['a bigint value', { 'X-A': 10n }],
    ['a function value', { 'X-A': () => 'x' }],
  ])('per-request headers with %s', async (_label, headers) => {
    const fetchMock = okFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    rejectedWithInvalidRequest(await failureOf(client.get('/x', { headers })));
    rejectedWithInvalidRequest(await failureOf(client.post('/x', { a: 1 }, { headers })));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([null, 'a=b', ['a', 'b'], 5, true, () => ({})])('headers that are not an object (%j) are refused', async (headers) => {
    const fetchMock = okFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    rejectedWithInvalidRequest(await failureOf(client.get('/x', { headers })));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('default headers are checked when the client is created, not on the first request', () => {
    for (const headers of [{ 'Bad Name': 'x' }, { 'X-A': { a: 1 } }, { 'X-A': 'a\nb' }, null, 'x', 5]) {
      let error;
      try {
        createHttpClient({ baseUrl: BASE, headers });
      } catch (caught) {
        error = caught;
      }
      rejectedWithInvalidRequest(error);
    }
  });

  it('never prints the value of a bad header (it may be a token)', async () => {
    const client = createHttpClient({ baseUrl: BASE, fetch: okFetch() });
    const error = await failureOf(client.get('/x', { headers: { Authorization: 'Bearer super-secret-token\nInjected: 1' } }));
    rejectedWithInvalidRequest(error);
    expect(error.message).not.toContain('super-secret-token');
    expect(error.message).toContain('Authorization');
  });

  it('keeps the original TypeError as the cause for debugging', async () => {
    const client = createHttpClient({ baseUrl: BASE, fetch: okFetch() });
    const error = await failureOf(client.get('/x', { headers: { 'Bad Name': 'x' } }));
    expect(error.cause).toBeInstanceOf(TypeError);
  });

  it('accepts strings, numbers and a Headers object', async () => {
    const fetchMock = okFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock, headers: { 'X-Version': 3 } });
    await client.get('/x', { headers: { 'X-Retry': 0, 'X-Name': 'abc' } });
    await client.get('/x', { headers: new Headers({ 'X-From-Headers': 'yes' }) });
    const first = fetchMock.mock.calls[0][1].headers;
    expect(first.get('X-Version')).toBe('3');
    expect(first.get('X-Retry')).toBe('0');
    expect(first.get('X-Name')).toBe('abc');
    expect(fetchMock.mock.calls[1][1].headers.get('X-From-Headers')).toBe('yes');
  });

  it('a network TypeError from fetch is still reported as NETWORK_ERROR, not as an invalid request', async () => {
    const client = createHttpClient({
      baseUrl: BASE,
      fetch: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    expect((await failureOf(client.get('/x'))).code).toBe(ERROR_CODES.NETWORK_ERROR);
  });
});

describe('m2: invalid options never leak a raw TypeError', () => {
  it.each([null, 'text', 5, true, [], () => ({})])('options %j are refused with a consistent message', async (options) => {
    const fetchMock = okFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    for (const call of [
      () => client.get('/x', options),
      () => client.delete('/x', options),
      () => client.post('/x', { a: 1 }, options),
      () => client.put('/x', { a: 1 }, options),
      () => client.patch('/x', { a: 1 }, options),
      () => client.request('GET', '/x', options),
    ]) {
      const error = await failureOf(call());
      rejectedWithInvalidRequest(error);
      expect(error.message).toBe('options must be an object.');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('options that are simply left out still work', async () => {
    const client = createHttpClient({ baseUrl: BASE, fetch: okFetch() });
    expect((await client.get('/x')).status).toBe(200);
    expect((await client.post('/x', { a: 1 })).status).toBe(200);
    expect((await client.delete('/x')).status).toBe(200);
  });

  it.each([{}, 'x', 5, null, new AbortController(), { aborted: 'no', addEventListener() {} }])('a signal that is not an AbortSignal (%j) is refused', async (signal) => {
    const fetchMock = okFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    rejectedWithInvalidRequest(await failureOf(client.get('/x', { signal })));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['everything', '', 5, null, true])('credentials %j are refused per request and at creation', async (credentials) => {
    const client = createHttpClient({ baseUrl: BASE, fetch: okFetch() });
    rejectedWithInvalidRequest(await failureOf(client.get('/x', { credentials })));
    expect(() => createHttpClient({ baseUrl: BASE, credentials })).toThrow(AppError);
  });

  it('an unexpected error while the call is being prepared (a throwing getter) still comes out as an AppError', async () => {
    const fetchMock = okFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const cause = new RangeError('boom');
    const hostile = [
      { get query() { throw cause; } },
      { get body() { throw cause; } },
      { get signal() { throw cause; } },
      { get headers() { throw cause; } },
      { headers: Object.defineProperty({}, 'X-A', { enumerable: true, get() { throw cause; } }) },
    ];
    for (const options of hostile) {
      const error = await failureOf(client.request('POST', '/x', options));
      rejectedWithInvalidRequest(error);
      expect(error.message).toBe('The request could not be prepared.');
      expect(error.cause).toBe(cause);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a sweep of wrong calls never produces anything but an AppError', async () => {
    const client = createHttpClient({ baseUrl: BASE, fetch: okFetch() });
    const calls = [
      () => client.request(),
      () => client.request('GET'),
      () => client.request(undefined, '/x'),
      () => client.get(),
      () => client.get(5),
      () => client.get('/x', { query: 5 }),
      () => client.get('/x', { query: [] }),
      () => client.get('/x', { parseAs: 7 }),
      () => client.get('/x', { headers: { 'X-A': Symbol('s') } }),
      () => client.post('/x', Symbol('body')),
      () => client.post('/x', { a: 1 }, { headers: { 'Bad Name': 1 } }),
      () => client.get('/x', { timeoutMs: 'soon' }),
    ];
    for (const call of calls) {
      const error = await failureOf(call());
      expect(error).toBeInstanceOf(AppError);
      expect(error).not.toBeInstanceOf(TypeError);
    }
  });
});

describe('m3: the client and the configuration share one set of base URL rules', () => {
  const BASES = [
    // valid
    '/api/v1',
    '/api/v1/',
    '/',
    '  /api/v1  ',
    'https://api.example.com/api/v1',
    'https://api.example.com/api/v1/',
    'https://api.example.com',
    'http://localhost:3000/api/v1',
    'http://[::1]:3000/api',
    'HTTPS://Host.Example/Api/',
    // invalid
    '',
    '   ',
    'api/v1',
    '//evil.example/api',
    'ftp://host/api',
    'javascript:alert(1)',
    'https://user:secret@host/api',
    '/api?x=1',
    '/api#top',
    'https://host/api?x=1',
    '/api/../x',
    '/api v1',
    '/api\\v1',
    '/api/%2e%2e',
    'https://host:abc/api',
    'http://host:99999/api',
    'https://exa mple.com/api',
    'https://',
  ];

  it.each(BASES)('%j is judged the same by both', (base) => {
    const normalized = normalizeApiBaseUrl(base);
    if (normalized === null) {
      expect(() => createHttpClient({ baseUrl: base })).toThrow(AppError);
      expect(() => buildRequestUrl(base, '/x')).toThrow(AppError);
    } else {
      expect(() => createHttpClient({ baseUrl: base })).not.toThrow();
      expect(buildRequestUrl(base, '/x')).toBe(`${normalized}/x`);
    }
  });

  it.each(['https://host:abc/api', 'http://host:99999/api', '', 'https://'])('the invalid base %j is INVALID_REQUEST, never a NETWORK_ERROR', (base) => {
    let error;
    try {
      createHttpClient({ baseUrl: base });
    } catch (caught) {
      error = caught;
    }
    rejectedWithInvalidRequest(error);
    expect(error.code).not.toBe(ERROR_CODES.NETWORK_ERROR);
  });

  it('the same invalid base in the configuration is a ConfigError', () => {
    for (const base of ['https://host:abc/api', 'http://host:99999/api']) {
      expect(() => parseConfig({ DEV: true, VITE_API_MODE: 'real', VITE_API_BASE_URL: base })).toThrow(ConfigError);
    }
  });

  it('an invalid base is detected before any request, so fetch is never called', () => {
    const fetchMock = okFetch();
    expect(() => createHttpClient({ baseUrl: 'https://host:abc/api', fetch: fetchMock })).toThrow(AppError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
