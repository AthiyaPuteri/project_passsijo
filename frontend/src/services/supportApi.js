import { AppError, ERROR_CODES } from './appError.js';
import { isValidId } from '../utils/identifiers.js';
import { MAX_SUPPORT_PAGE_SIZE, normalizeSupportCaseDetail, normalizeSupportCasePage } from '../utils/supportContract.js';

/**
 * Domain service of the customer Support, READ side only (Batch 19b; OpenAPI Support, backend/docs/openapi.yaml read only), on the read transport:
 *
 *   listCases   GET /support/cases?page&pageSize      my cases, newest first, without messages. The contract has NO search, sort, status or category filter, and none is sent.
 *   getCase     GET /support/cases/{caseId}           one of my cases with its messages (oldest first). Another customer's case answers 404 CASE_NOT_FOUND, exactly like a missing one.
 *
 * Nothing here writes: the transport it receives offers `get` only. Opening a case and replying are Batch 19c (there is no Support write transport yet). The input is checked BEFORE anything is sent (a bad id or page is
 * INVALID_REQUEST and nothing goes out). An answer that is not what the contract promises is INVALID_RESPONSE; so is an answer about another page or another case than the one asked for: it would be shown in a context
 * it is not about. Nothing is kept: no cache, no store, no timer.
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport the read transport (services/readTransport.js)
 */
export function createSupportApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createSupportApi needs a read transport.');
  const invalid = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });

  async function read(path, normalize, { signal, query } = {}) {
    const { data } = await transport.get(path, { signal, query });
    try {
      return normalize(data);
    } catch (cause) {
      throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
    }
  }

  return Object.freeze({
    /** @returns {Promise<ReturnType<typeof normalizeSupportCasePage>>} */
    listCases({ page = 1, pageSize = 20, signal } = {}) {
      if (!Number.isSafeInteger(page) || page < 1) return Promise.reject(invalid('page must be a whole number of at least 1.'));
      if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_SUPPORT_PAGE_SIZE) return Promise.reject(invalid('pageSize must be a whole number from 1 to 100.'));
      return read('/support/cases', (body) => {
        const answer = normalizeSupportCasePage(body);
        if (answer.page !== page) throw new TypeError('The answer is about another page.');
        return answer;
      }, { signal, query: { page, pageSize } });
    },

    /** @returns {Promise<ReturnType<typeof normalizeSupportCaseDetail>>} */
    getCase({ caseId, signal } = {}) {
      if (!isValidId(caseId)) return Promise.reject(invalid('caseId must be a positive whole number.'));
      return read(`/support/cases/${caseId}`, (body) => {
        const supportCase = normalizeSupportCaseDetail(body);
        if (supportCase.caseId !== caseId) throw new TypeError('The answer is about another case.');
        return supportCase;
      }, { signal });
    },
  });
}
