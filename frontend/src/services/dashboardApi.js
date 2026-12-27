import { AppError, ERROR_CODES } from './appError.js';
import {
  normalizeAccounts, normalizeCash, normalizeFeed, normalizeIndexBars, normalizeIndices, normalizeInstruments, normalizeMarketSummary, normalizeOrders, normalizePerformance,
  normalizePositions, normalizeResearch,
} from '../utils/dashboardContract.js';

/**
 * Domain service of the customer Beranda (Batch 9b; FE guide §8.2): one READ function per endpoint of the contract
 * (backend/docs/openapi.yaml, read only), on top of the read transport. There is no "dashboard summary" endpoint in the contract,
 * so the screen is made of these independent reads.
 *
 *   listAccounts       GET /accounts
 *   getPerformance     GET /accounts/{accountId}/performance?paperRunId
 *   getCash            GET /accounts/{accountId}/cash?paperRunId
 *   listPositions      GET /accounts/{accountId}/positions?paperRunId
 *   listOrders         GET /orders?accountId&paperRunId&page&pageSize
 *   listInstruments    GET /instruments?pageSize
 *   getIndices         GET /market/indices
 *   getIndexBars       GET /market/indices/{indexId}/bars?from&to   (daily levels, at most 366 days)
 *   getMarketSummary   GET /market/summary                          (the newest day with prices; 404 when there is none)
 *   listResearch       GET /research?pageSize
 *   listFeed           GET /feed?pageSize
 *
 * Nothing here writes: the transport it receives offers `get` only. A failure is the transport's AppError; an answer that is not
 * what the contract promises is INVALID_RESPONSE. Nothing is kept: no cache, no store.
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport the read transport (services/readTransport.js)
 */
export function createDashboardApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createDashboardApi needs a read transport.');

  async function read(path, normalize, { signal, query } = {}) {
    const { data } = await transport.get(path, { signal, query });
    try {
      return normalize(data);
    } catch (cause) {
      throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
    }
  }

  const scope = (paperRunId) => ({ paperRunId });
  const accountPath = (accountId, name) => `/accounts/${encodeURIComponent(String(accountId))}/${name}`;

  return Object.freeze({
    listAccounts: ({ signal } = {}) => read('/accounts', normalizeAccounts, { signal }),
    getPerformance: ({ accountId, paperRunId, signal }) => read(accountPath(accountId, 'performance'), normalizePerformance, { signal, query: scope(paperRunId) }),
    getCash: ({ accountId, paperRunId, signal }) => read(accountPath(accountId, 'cash'), normalizeCash, { signal, query: scope(paperRunId) }),
    listPositions: ({ accountId, paperRunId, signal }) => read(accountPath(accountId, 'positions'), normalizePositions, { signal, query: scope(paperRunId) }),
    listOrders: ({ accountId, paperRunId, pageSize = 3, signal }) => read('/orders', normalizeOrders, { signal, query: { accountId, paperRunId, page: 1, pageSize } }),
    listInstruments: ({ signal } = {}) => read('/instruments', normalizeInstruments, { signal, query: { page: 1, pageSize: 100 } }),
    getIndices: ({ signal } = {}) => read('/market/indices', normalizeIndices, { signal }),
    getIndexBars: ({ indexId, from, to, signal }) => read(`/market/indices/${encodeURIComponent(String(indexId))}/bars`, (body) => {
      const answer = normalizeIndexBars(body);
      if (answer.indexId !== indexId) throw new TypeError('The answer is about another index.');
      return answer.closes;
    }, { signal, query: { from, to } }),
    getMarketSummary: ({ signal } = {}) => read('/market/summary', normalizeMarketSummary, { signal }),
    listResearch: ({ pageSize = 2, signal } = {}) => read('/research', normalizeResearch, { signal, query: { page: 1, pageSize } }),
    listFeed: ({ pageSize = 2, signal } = {}) => read('/feed', normalizeFeed, { signal, query: { page: 1, pageSize } }),
  });
}
