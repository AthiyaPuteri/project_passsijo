import { describe, expect, it, vi } from 'vitest';
import { AppError } from './appError.js';
import { createDashboardApi } from './dashboardApi.js';

const answer = (data) => vi.fn(async () => ({ data }));
const make = (data) => {
  const get = answer(data);
  return { get, api: createDashboardApi({ get }) };
};

describe('the data service of the Beranda', () => {
  it('needs a read transport', () => {
    expect(() => createDashboardApi()).toThrow(TypeError);
    expect(() => createDashboardApi({})).toThrow(TypeError);
  });

  it.each([
    ['listAccounts', {}, '/accounts', undefined, { data: [] }],
    ['getPerformance', { accountId: 1, paperRunId: 2 }, '/accounts/1/performance', { paperRunId: 2 }, null],
    ['getCash', { accountId: 1, paperRunId: 2 }, '/accounts/1/cash', { paperRunId: 2 }, null],
    ['listPositions', { accountId: 1, paperRunId: 2 }, '/accounts/1/positions', { paperRunId: 2 }, { data: [] }],
    ['listOrders', { accountId: 1, paperRunId: 2 }, '/orders', { accountId: 1, paperRunId: 2, page: 1, pageSize: 3 }, { data: [] }],
    ['listInstruments', {}, '/instruments', { page: 1, pageSize: 100 }, { data: [] }],
    ['getIndices', {}, '/market/indices', undefined, null],
    ['getIndexBars', { indexId: 1, from: '2025-12-11', to: '2026-12-10' }, '/market/indices/1/bars', { from: '2025-12-11', to: '2026-12-10' }, { indexId: 1, data: [] }],
    ['getMarketSummary', {}, '/market/summary', undefined, null],
    ['listResearch', {}, '/research', { page: 1, pageSize: 2 }, { data: [] }],
    ['listFeed', {}, '/feed', { page: 1, pageSize: 2 }, { data: [] }],
  ])('%s reads exactly the endpoint of the contract', async (name, input, path, query, body) => {
    const { get, api } = make(body);
    const signal = new AbortController().signal;
    await api[name]({ ...input, signal }).catch(() => {}); // an unreadable body is not what is being checked here
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(path, { signal, query });
  });

  it('an answer that is not what the contract promises is INVALID_RESPONSE, never a guess', async () => {
    const { api } = make({ data: 'not a list' });
    await expect(api.listFeed()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    await expect(api.listFeed()).rejects.toBeInstanceOf(AppError);
  });

  it('a transport failure passes through unchanged', async () => {
    const failure = new AppError('x', { code: 'SERVICE_UNAVAILABLE', status: 503 });
    const api = createDashboardApi({ get: vi.fn(async () => { throw failure; }) });
    await expect(api.getIndices()).rejects.toBe(failure);
  });

  it('offers reads only: the transport it is given has get, and the service has no write function', () => {
    const { api } = make(null);
    expect(Object.keys(api).sort()).toEqual(['getCash', 'getIndexBars', 'getIndices', 'getMarketSummary', 'getPerformance', 'listAccounts', 'listFeed', 'listInstruments', 'listOrders', 'listPositions', 'listResearch']);
    expect(Object.isFrozen(api)).toBe(true);
  });

  it('puts the account in the path as one safe segment', async () => {
    const { get, api } = make(null);
    await api.getCash({ accountId: '1/../2', paperRunId: 1 }).catch(() => {});
    expect(get.mock.calls[0][0]).toBe('/accounts/1%2F..%2F2/cash');
  });
});
