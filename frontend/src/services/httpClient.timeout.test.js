import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES, isAbortError } from './appError.js';
import { DEFAULT_TIMEOUT_MS, createHttpClient, getHttpClient } from './httpClient.js';

// Regression tests for review finding m4: default timeout of 30,000 ms, `timeoutMs` per request,
// 0 turns it off, REQUEST_TIMEOUT for a timeout and REQUEST_ABORTED for a manual abort.

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const BASE = '/api/v1';

const jsonResponse = (body = {}, init = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' }, ...init });

/** Never answers; rejects with the signal's reason when the signal is aborted (like the real fetch). */
function hangingFetch() {
  const calls = [];
  const fetchMock = vi.fn(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        calls.push(init);
        init.signal?.addEventListener('abort', () => reject(init.signal.reason));
      }),
  );
  return { fetchMock, calls };
}

/** Track whether a promise has settled, without waiting for it. */
function track(promise) {
  const state = { settled: false, error: undefined, value: undefined };
  promise.then(
    (value) => {
      state.settled = true;
      state.value = value;
    },
    (error) => {
      state.settled = true;
      state.error = error;
    },
  );
  return state;
}

describe('default timeout', () => {
  it('is 30,000 ms', () => {
    expect(DEFAULT_TIMEOUT_MS).toBe(30_000);
  });

  it('fails with REQUEST_TIMEOUT after exactly 30,000 ms and not before', async () => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const state = track(client.get('/x'));

    await vi.advanceTimersByTimeAsync(29_999);
    expect(state.settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(state.settled).toBe(true);
    expect(state.error).toBeInstanceOf(AppError);
    expect(state.error).toMatchObject({ code: ERROR_CODES.REQUEST_TIMEOUT, status: null });
    expect(state.error.cause?.name).toBe('TimeoutError');
    expect(isAbortError(state.error)).toBe(false);
  });

  it('a request that answers in time is not affected', async () => {
    const client = createHttpClient({ baseUrl: BASE, fetch: async () => jsonResponse({ ok: true }) });
    expect((await client.get('/x')).data).toEqual({ ok: true });
    await vi.advanceTimersByTimeAsync(60_000); // nothing fires later
  });

  it('the timeout covers reading the body too', async () => {
    const fetchMock = vi.fn(async (_url, init) => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'Content-Type': 'application/json' }),
      text: () => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))),
    }));
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const state = track(client.get('/x'));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(state.error).toMatchObject({ code: ERROR_CODES.REQUEST_TIMEOUT });
  });

  it('is still a timeout when the engine rejects fetch with a generic AbortError instead of the reason', async () => {
    // Older engines reject with an AbortError whatever reason the signal carries. Our own timer decides.
    const fetchMock = vi.fn(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new DOMException('The user aborted a request.', 'AbortError')));
        }),
    );
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const state = track(client.post('/orders', { a: 1 }));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(state.error).toMatchObject({ code: ERROR_CODES.REQUEST_TIMEOUT, outcomeUncertain: true });
    expect(isAbortError(state.error)).toBe(false);
  });

  it('is still an abort when the engine rejects with a generic AbortError after a manual abort', async () => {
    const fetchMock = vi.fn(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new DOMException('The user aborted a request.', 'AbortError')));
        }),
    );
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const controller = new AbortController();
    const state = track(client.get('/x', { signal: controller.signal }));
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(state.error.code).toBe(ERROR_CODES.REQUEST_ABORTED);
  });

  it('a timeout is not retried', async () => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const state = track(client.get('/x'));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(state.settled).toBe(true);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('custom timeout', () => {
  it('timeoutMs on a request is used instead of the default', async () => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const state = track(client.get('/x', { timeoutMs: 50 }));
    await vi.advanceTimersByTimeAsync(49);
    expect(state.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(state.error).toMatchObject({ code: ERROR_CODES.REQUEST_TIMEOUT });
  });

  it('a longer timeout than the default is honoured', async () => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const state = track(client.get('/x', { timeoutMs: 120_000 }));
    await vi.advanceTimersByTimeAsync(119_999);
    expect(state.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(state.error.code).toBe(ERROR_CODES.REQUEST_TIMEOUT);
  });

  it('a client-level timeoutMs applies to every request, and a request can override it', async () => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock, timeoutMs: 100 });
    const byClient = track(client.get('/a'));
    const byRequest = track(client.get('/b', { timeoutMs: 20 }));
    await vi.advanceTimersByTimeAsync(20);
    expect(byRequest.error).toMatchObject({ code: ERROR_CODES.REQUEST_TIMEOUT });
    expect(byClient.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(80);
    expect(byClient.error).toMatchObject({ code: ERROR_CODES.REQUEST_TIMEOUT });
  });

  it('getHttpClient passes the option on', async () => {
    vi.stubEnv('VITE_API_MODE', 'mock');
    vi.stubEnv('VITE_API_BASE_URL', '');
    const { fetchMock } = hangingFetch();
    const client = getHttpClient({ fetch: fetchMock, timeoutMs: 10 });
    const state = track(client.get('/x'));
    await vi.advanceTimersByTimeAsync(10);
    expect(state.error.code).toBe(ERROR_CODES.REQUEST_TIMEOUT);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, '5', null, {}, 2 ** 31, true])('timeoutMs %j is refused', async (timeoutMs) => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const error = await client.get('/x', { timeoutMs }).catch((caught) => caught);
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(() => createHttpClient({ baseUrl: BASE, timeoutMs })).toThrow(AppError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('timeout turned off', () => {
  it('timeoutMs 0 sets no timer and the request can wait as long as it needs', async () => {
    let answer;
    const fetchMock = vi.fn(() => new Promise((resolve) => (answer = resolve)));
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const state = track(client.get('/x', { timeoutMs: 0 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(60 * 60 * 1000); // one hour
    expect(state.settled).toBe(false);

    answer(jsonResponse({ late: true }));
    await vi.advanceTimersByTimeAsync(0);
    expect(state.value.data).toEqual({ late: true });
  });

  it('a client-level 0 turns it off for all requests, and a request can still ask for one', async () => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock, timeoutMs: 0 });
    const off = track(client.get('/a'));
    const on = track(client.get('/b', { timeoutMs: 25 }));
    await vi.advanceTimersByTimeAsync(25);
    expect(on.error).toMatchObject({ code: ERROR_CODES.REQUEST_TIMEOUT });
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(off.settled).toBe(false);
  });

  it('with no timeout the signal of the caller is passed to fetch as it is', async () => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const controller = new AbortController();
    const state = track(client.get('/x', { timeoutMs: 0, signal: controller.signal }));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(state.error.code).toBe(ERROR_CODES.REQUEST_ABORTED);
  });
});

describe('manual abort stays an abort', () => {
  it('aborting while a timeout is active gives REQUEST_ABORTED, not REQUEST_TIMEOUT', async () => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const controller = new AbortController();
    const state = track(client.get('/x', { signal: controller.signal }));
    await vi.advanceTimersByTimeAsync(1_000);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(state.error).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
    expect(isAbortError(state.error)).toBe(true);
  });

  it('after a manual abort the timer is gone and no timeout error follows', async () => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const controller = new AbortController();
    const state = track(client.get('/x', { signal: controller.signal }));
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(state.error.code).toBe(ERROR_CODES.REQUEST_ABORTED);
  });

  it('the signal fetch receives follows the caller: aborting the caller aborts fetch with the caller\'s reason', async () => {
    const { fetchMock, calls } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const controller = new AbortController();
    track(client.get('/x', { signal: controller.signal }));
    await vi.advanceTimersByTimeAsync(0);
    expect(calls[0].signal.aborted).toBe(false);
    controller.abort(new DOMException('left the page', 'AbortError'));
    expect(calls[0].signal.aborted).toBe(true);
    expect(calls[0].signal.reason.message).toBe('left the page');
  });

  it('a signal that is already aborted sends nothing and starts no timer', async () => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const controller = new AbortController();
    controller.abort();
    const error = await client.get('/x', { signal: controller.signal }).catch((caught) => caught);
    expect(error.code).toBe(ERROR_CODES.REQUEST_ABORTED);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a caller signal that carries a TimeoutError reason (AbortSignal.timeout style) is a timeout', async () => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const controller = new AbortController();
    const state = track(client.get('/x', { signal: controller.signal }));
    await vi.advanceTimersByTimeAsync(0);
    controller.abort(new DOMException('timed out', 'TimeoutError'));
    await vi.advanceTimersByTimeAsync(0);
    expect(state.error.code).toBe(ERROR_CODES.REQUEST_TIMEOUT);
  });
});

describe('timers and listeners are cleaned up', () => {
  const failures = {
    'a successful response': () => jsonResponse({ ok: true }),
    'an HTTP error with JSON': () => jsonResponse({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 }),
    'an HTTP error with a proxy page': () => new Response('<html>502</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }),
    'a 204 response': () => new Response(null, { status: 204 }),
    'a broken JSON body': () => new Response('{"oops":', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    'a network error': () => {
      throw new TypeError('Failed to fetch');
    },
  };

  it.each(Object.keys(failures))('no timer is left after %s', async (label) => {
    const client = createHttpClient({ baseUrl: BASE, fetch: async () => failures[label]() });
    await client.get('/x').catch(() => {});
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(Object.keys(failures))('the listener on the caller\'s signal is removed after %s', async (label) => {
    const client = createHttpClient({ baseUrl: BASE, fetch: async () => failures[label]() });
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    await client.get('/x', { signal: controller.signal }).catch(() => {});
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
  });

  it('after the request ended, aborting the caller does not touch the finished request\'s signal', async () => {
    const seen = [];
    const client = createHttpClient({
      baseUrl: BASE,
      fetch: async (_url, init) => {
        seen.push(init.signal);
        return jsonResponse();
      },
    });
    const controller = new AbortController();
    await client.get('/x', { signal: controller.signal });
    controller.abort();
    expect(seen[0].aborted).toBe(false);
  });

  it('no timer is left after a timeout fired, an abort, or an invalid request', async () => {
    const { fetchMock } = hangingFetch();
    const client = createHttpClient({ baseUrl: BASE, fetch: fetchMock });
    const timedOut = track(client.get('/x', { timeoutMs: 10 }));
    await vi.advanceTimersByTimeAsync(10);
    expect(timedOut.settled).toBe(true);
    expect(vi.getTimerCount()).toBe(0);

    await client.get('//bad').catch(() => {});
    expect(vi.getTimerCount()).toBe(0);
  });

  it('many requests do not pile up timers', async () => {
    const client = createHttpClient({ baseUrl: BASE, fetch: async () => jsonResponse() });
    for (let index = 0; index < 50; index += 1) await client.get('/x');
    expect(vi.getTimerCount()).toBe(0);
  });
});
