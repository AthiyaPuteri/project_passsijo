import { AppError, ERROR_CODES } from './appError.js';
import { normalizeAccountRuns, normalizeCashActivity, normalizePortfolioCash, normalizePortfolioPerformance, normalizePortfolioPositions } from '../utils/portfolioContract.js';

/**
 * Domain service of the Portofolio (Batch 12b; FE guide §8.2): one READ function per endpoint of the contract (backend/docs/openapi.yaml, read only), on top of the read transport.
 *
 *   getPerformance   GET /accounts/{accountId}/performance?paperRunId   equity, profit/loss, valuation of each holding
 *   getCash          GET /accounts/{accountId}/cash?paperRunId          cash and buying power
 *   listPositions    GET /accounts/{accountId}/positions?paperRunId     holdings
 *   getAccountRuns   GET /accounts/{accountId}                          the account with all its runs
 *
 * The contract has NO portfolio-summary, allocation or cash-ledger endpoint (see docs/batches/batch-12-portfolio.md), so there is none here. The account and the run are ASKED FOR, and the answer
 * must SAY it is about them: an answer for another account or run is INVALID_RESPONSE (it would be shown in a context it is not about). Nothing here writes: the transport offers `get` only. A failure is
 * the transport's AppError. Nothing is kept: no cache, no store.
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport the read transport (services/readTransport.js)
 */
export function createPortfolioApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createPortfolioApi needs a read transport.');

  async function read(path, normalize, { signal, query } = {}) {
    const { data } = await transport.get(path, { signal, query });
    try {
      return normalize(data);
    } catch (cause) {
      throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
    }
  }

  const accountPath = (accountId, name = '') => `/accounts/${encodeURIComponent(String(accountId))}${name}`;
  const belongsTo = (answer, accountId, paperRunId) => {
    if (answer.accountId !== accountId) throw new TypeError('The answer is about another account.');
    if (answer.paperRunId !== paperRunId) throw new TypeError('The answer is about another run.');
    return answer;
  };

  return Object.freeze({
    getPerformance: ({ accountId, paperRunId, signal }) => read(accountPath(accountId, '/performance'), (body) => belongsTo(normalizePortfolioPerformance(body), accountId, paperRunId), { signal, query: { paperRunId } }),
    getCash: ({ accountId, paperRunId, signal }) => read(accountPath(accountId, '/cash'), (body) => belongsTo(normalizePortfolioCash(body), accountId, paperRunId), { signal, query: { paperRunId } }),
    listCashActivity: ({ accountId, paperRunId, page, pageSize, signal }) => read(accountPath(accountId, '/cash/activity'), (body) => {
      const answer = normalizeCashActivity(body);
      if (answer.paperRunId !== paperRunId) throw new TypeError('The answer is about another run.');
      return answer;
    }, { signal, query: { paperRunId, page, pageSize } }),
    listPositions: ({ accountId, paperRunId, signal }) => read(accountPath(accountId, '/positions'), (body) => belongsTo(normalizePortfolioPositions(body), accountId, paperRunId), { signal, query: { paperRunId } }),
    getAccountRuns: ({ accountId, signal }) => read(accountPath(accountId), (body) => {
      const answer = normalizeAccountRuns(body);
      if (answer.accountId !== accountId) throw new TypeError('The answer is about another account.');
      return answer;
    }, { signal }),
  });
}
