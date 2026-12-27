import { describe, expect, it, vi } from 'vitest';
import { ERROR_CODES } from './appError.js';
import { createPortfolioApi } from './portfolioApi.js';

const NOW = '2026-12-10T07:06:00Z';
const performanceBody = (accountId = 1, paperRunId = 2) => ({ accountId, paperRunId, asOf: NOW, valuationComplete: true, valuationStale: false, settledCash: '1.00', unsettledSellReceivables: '0.00', unsettledBuyPayables: '0.00', marketValue: '0.00', totalEquity: '1.00', netContributions: '1.00', netProfitLoss: '0.00', realizedProfitLoss: '0.00', unrealizedProfitLoss: '0.00', holdings: [] });
const cashBody = (accountId = 1, paperRunId = 2) => ({ accountId, paperRunId, settledCash: '1.00', unsettledBuyPayables: '0.00', unsettledSellReceivables: '0.00', buyingPower: '1.00', withdrawableCash: '1.00', asOf: NOW });
const positionsBody = (accountId = 1, paperRunId = 2) => ({ accountId, paperRunId, data: [] });
const accountBody = (accountId = 1) => ({ accountId, runs: [{ paperRunId: 2, status: 'ACTIVE', startedAt: NOW, endedAt: null }] });
const transportOf = (data) => ({ get: vi.fn(async () => ({ data })) });

describe('the Portofolio service', () => {
  it('needs a read transport, and offers reads only', () => {
    expect(() => createPortfolioApi(null)).toThrow(TypeError);
    expect(() => createPortfolioApi({})).toThrow(TypeError);
    const api = createPortfolioApi(transportOf({}));
    expect(Object.keys(api).sort()).toEqual(['getAccountRuns', 'getCash', 'getPerformance', 'listCashActivity', 'listPositions']);
    expect(Object.isFrozen(api)).toBe(true);
  });

  it.each([
    ['getPerformance', '/accounts/1/performance', performanceBody],
    ['getCash', '/accounts/1/cash', cashBody],
    ['listPositions', '/accounts/1/positions', positionsBody],
  ])('%s asks GET %s with the account in the path and the run in the query, and passes the signal on', async (name, path, body) => {
    const transport = transportOf(body());
    const signal = new AbortController().signal;
    await createPortfolioApi(transport)[name]({ accountId: 1, paperRunId: 2, signal });
    expect(transport.get).toHaveBeenCalledTimes(1);
    expect(transport.get).toHaveBeenCalledWith(path, { signal, query: { paperRunId: 2 } });
  });

  it('getAccountRuns asks GET /accounts/{id} and sends no run', async () => {
    const transport = transportOf(accountBody());
    await createPortfolioApi(transport).getAccountRuns({ accountId: 1 });
    expect(transport.get).toHaveBeenCalledWith('/accounts/1', { signal: undefined, query: undefined });
  });

  it('an id is encoded in the path (no path injection)', async () => {
    const transport = transportOf(cashBody());
    await expect(createPortfolioApi(transport).getCash({ accountId: '1/../2', paperRunId: 2 })).rejects.toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    expect(transport.get.mock.calls[0][0]).toBe('/accounts/1%2F..%2F2/cash');
  });

  it.each([
    ['getPerformance', performanceBody],
    ['getCash', cashBody],
    ['listPositions', positionsBody],
  ])('%s refuses an answer about another account or another run (INVALID_RESPONSE): it would be shown in a context it is not about', async (name, body) => {
    await expect(createPortfolioApi(transportOf(body(2, 2)))[name]({ accountId: 1, paperRunId: 2 })).rejects.toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    await expect(createPortfolioApi(transportOf(body(1, 3)))[name]({ accountId: 1, paperRunId: 2 })).rejects.toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    await expect(createPortfolioApi(transportOf(body(1, 2)))[name]({ accountId: 1, paperRunId: 2 })).resolves.toMatchObject({ accountId: 1, paperRunId: 2 });
  });

  it('getAccountRuns refuses the runs of another account', async () => {
    await expect(createPortfolioApi(transportOf(accountBody(9))).getAccountRuns({ accountId: 1 })).rejects.toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
  });

  it('a malformed answer is INVALID_RESPONSE with the cause kept, never a half-read answer', async () => {
    const error = await createPortfolioApi(transportOf({ accountId: 1, paperRunId: 2, settledCash: 5 })).getCash({ accountId: 1, paperRunId: 2 }).catch((e) => e);
    expect(error.code).toBe(ERROR_CODES.INVALID_RESPONSE);
    expect(error.cause).toBeInstanceOf(TypeError);
  });

  it('a failure of the transport is passed on as it is (the transport already normalized it)', async () => {
    const failure = Object.assign(new Error('down'), { status: 503 });
    const api = createPortfolioApi({ get: vi.fn(async () => { throw failure; }) });
    await expect(api.getPerformance({ accountId: 1, paperRunId: 2 })).rejects.toBe(failure);
  });
});
