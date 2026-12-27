// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHttpClient } from '../services/httpClient.js';
import { signInForBearer } from '../test/mockSignIn.js';
import { setupMockServer } from '../test/mockServer.js';
import {
  DEFAULT_DELAY_MS,
  ERROR_STATUSES,
  SCENARIO_DOMAINS,
  SCENARIO_NAMES,
  getScenario,
  normalizeScenario,
  resetScenario,
  scenarioFor,
  setScenario,
} from './scenarios.js';

const server = setupMockServer();
const client = createHttpClient({ baseUrl: '/api/v1' });
const get = (path, query) => client.get(path, query ? { query } : undefined);
const fail = async (promise) =>
  promise.then(
    () => {
      throw new Error('expected a rejection');
    },
    (error) => error,
  );

afterEach(() => vi.useRealTimers());

describe('scenario validation', () => {
  it('knows the supported scenarios and six error statuses', () => {
    expect(SCENARIO_NAMES).toEqual(['success', 'slow', 'error', 'empty', 'refreshServiceError']);
    expect(ERROR_STATUSES).toEqual([401, 403, 409, 429, 500, 503]);
  });

  it('a name alone is enough, with safe defaults', () => {
    expect(normalizeScenario('slow')).toMatchObject({ name: 'slow', delayMs: DEFAULT_DELAY_MS, domains: null });
    expect(normalizeScenario('error')).toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });
  });

  it('applies the defaults of each status: 429 and 503 carry Retry-After, the others do not', () => {
    expect(normalizeScenario({ name: 'error', status: 401 })).toMatchObject({ code: 'SESSION_EXPIRED', retryAfterSeconds: null });
    expect(normalizeScenario({ name: 'error', status: 409 })).toMatchObject({ code: 'PAPER_RUN_CLOSED', retryAfterSeconds: null });
    expect(normalizeScenario({ name: 'error', status: 429 }).retryAfterSeconds).toBe(30);
    expect(normalizeScenario({ name: 'error', status: 503 })).toMatchObject({ code: 'DATABASE_BUSY', retryAfterSeconds: 2 });
  });

  it.each([
    [undefined],
    [null],
    [42],
    [[]],
    ['unknown'],
    [{ name: 'nope' }],
    [{ name: 'error', status: 418 }],
    [{ name: 'error', status: '500' }],
    [{ name: 'slow', delayMs: -1 }],
    [{ name: 'slow', delayMs: 60001 }],
    [{ name: 'slow', delayMs: 1.5 }],
    [{ name: 'error', code: 'lowercase' }],
    [{ name: 'error', code: 5 }],
    [{ name: 'error', retryAfterSeconds: -1 }],
    [{ name: 'error', retryAfterSeconds: 86401 }],
    [{ name: 'error', domains: [] }],
    [{ name: 'error', domains: ['nothing'] }],
    [{ name: 'error', domains: 'orders' }],
    [{ name: 'error', extra: true }],
  ])('rejects %j', (input) => {
    expect(() => normalizeScenario(input)).toThrow(RangeError);
  });

  it('a rejected scenario leaves the active one unchanged', () => {
    setScenario('empty');
    expect(() => setScenario({ name: 'error', status: 418 })).toThrow(RangeError);
    expect(getScenario().name).toBe('empty');
  });

  it('is frozen, de-duplicates domains, and reset gives success', () => {
    const scenario = setScenario({ name: 'error', domains: ['orders', 'orders'] });
    expect(Object.isFrozen(scenario)).toBe(true);
    expect(scenario.domains).toEqual(['orders']);
    resetScenario();
    expect(getScenario().name).toBe('success');
  });

  it('refuses an unknown domain name', () => {
    expect(() => scenarioFor('nothing')).toThrow(RangeError);
    for (const domain of SCENARIO_DOMAINS) expect(scenarioFor(domain).name).toBe('success');
  });
});

describe('success', () => {
  it('is the default', async () => {
    expect((await get('/accounts')).status).toBe(200);
  });
});

describe('error scenarios reach the Batch 4 client as AppError', () => {
  it.each([
    [401, 'SESSION_EXPIRED', null],
    [403, 'FORBIDDEN', null],
    [409, 'PAPER_RUN_CLOSED', null],
    [429, 'TOO_MANY_REQUESTS', 30],
    [500, 'INTERNAL_ERROR', null],
    [503, 'DATABASE_BUSY', 2],
  ])('%i -> %s (Retry-After %s)', async (status, code, retryAfterSeconds) => {
    setScenario({ name: 'error', status });
    const error = await fail(get('/accounts/1/cash'));
    expect(error).toMatchObject({ name: 'AppError', status, code, retryAfterSeconds });
    expect(error.requestId).toMatch(/^mock-req-/);
    expect(error.message).toBeTruthy();
  });

  it('a custom code and Retry-After are honoured', async () => {
    setScenario({ name: 'error', status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 7 });
    expect(await fail(get('/me'))).toMatchObject({ status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 7 });
  });

  it('every endpoint obeys the scenario', async () => {
    setScenario({ name: 'error', status: 500 });
    const calls = [
      ['/me'],
      ['/accounts'],
      ['/accounts/1'],
      ['/instruments'],
      ['/instruments/1'],
      ['/instruments/1/quote'],
      ['/instruments/1/bars'],
      ['/orders', { accountId: 1 }],
      ['/orders/1'],
      ['/accounts/1/positions'],
      ['/accounts/1/cash'],
      ['/accounts/1/performance'],
    ];
    for (const [path, query] of calls) expect((await fail(get(path, query))).status, path).toBe(500);
  });

  it('is scoped to the chosen domains only', async () => {
    setScenario({ name: 'error', status: 503, domains: ['orders'] });
    expect((await fail(get('/orders/1'))).status).toBe(503);
    expect((await get('/accounts')).status).toBe(200);
    expect((await get('/accounts/1/cash')).status).toBe(200);
  });

  it('does not retry by itself: one call is exactly one request', async () => {
    setScenario({ name: 'error', status: 503 });
    const seen = [];
    const listener = ({ request }) => seen.push(request.url);
    server.events.on('request:start', listener);
    await fail(get('/me'));
    server.events.removeListener('request:start', listener);
    expect(seen).toHaveLength(1);
  });

  it('a scenario is gone in the next test (reset by setupMockServer)', () => {
    expect(getScenario().name).toBe('success');
  });
});

describe('slow', () => {
  it('answers after the delay, with the normal data', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    setScenario({ name: 'slow', delayMs: 300 });
    let done = false;
    const pending = get('/accounts').then((result) => {
      done = true;
      return result;
    });
    await vi.advanceTimersByTimeAsync(299);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(10);
    expect((await pending).data.data).toHaveLength(1);
  });

  it('delayMs 0 answers at once', async () => {
    setScenario({ name: 'slow', delayMs: 0 });
    expect((await get('/accounts')).status).toBe(200);
  });

  it('a slow answer longer than the client timeout becomes REQUEST_TIMEOUT (Batch 4 behaviour)', async () => {
    setScenario({ name: 'slow', delayMs: 2000 });
    const error = await fail(client.get('/me', { timeoutMs: 50 }));
    expect(error.code).toBe('REQUEST_TIMEOUT');
  });
});

describe('empty', () => {
  it.each([['/accounts'], ['/instruments'], ['/instruments/1/bars'], ['/orders?accountId=1'], ['/accounts/1/positions']])(
    '%s has an empty list inside a valid envelope',
    async (path) => {
      setScenario('empty');
      const [pathname, search = ''] = path.split('?');
      const { data } = await get(pathname, Object.fromEntries(new URLSearchParams(search)));
      expect(data.data).toEqual([]);
    },
  );

  it('keeps pagination fields and totals consistent', async () => {
    setScenario('empty');
    expect((await get('/orders', { accountId: 1 })).data).toMatchObject({ data: [], page: 1, pageSize: 20, total: 0, paperRunId: 2 });
    expect((await get('/instruments')).data.total).toBe(0);
  });

  it('cash and performance describe a fresh run', async () => {
    setScenario('empty');
    const cash = (await get('/accounts/1/cash')).data;
    expect(cash.buyingPower).toBe(cash.settledCash);
    expect(cash.reservedForBuyOrders).toBe('0.00');
    expect((await get('/accounts/1/performance')).data).toMatchObject({ netProfitLoss: '0.00', holdings: [], returnPercent: '0.00' });
  });

  it('a missing single resource is the documented 404', async () => {
    setScenario('empty');
    expect((await fail(get('/orders/1'))).code).toBe('ORDER_NOT_FOUND');
  });

  it('the signed-in user stays available (the empty state does not touch /me)', async () => {
    const { headers } = await signInForBearer(client);
    setScenario('empty');
    expect((await client.get('/me', { headers })).status).toBe(200);
  });
});
