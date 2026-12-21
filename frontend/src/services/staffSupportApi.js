import { AppError, ERROR_CODES } from './appError.js';
import { isCaseId, normalizeStaffCaseDetail, normalizeStaffCaseList, SCOPES } from '../utils/staffSupportContract.js';

/**
 * The two READS of Staff Support (Batch 21d) on the staff read transport (staffReadTransport.js): the queue / my cases, and one case with its INTERNAL notes. Each makes ONE GET, nothing is kept, nothing is polled. It does NOT use the customer
 * Support reads (they answer only the customer's own cases, with no internal note). A failure of the transport is passed on as its AppError (a 403 stays a 403 for the screen to word, a 404 CASE_NOT_FOUND too); an answer that is not what the
 * contract promises, an unknown visibility included, is INVALID_RESPONSE and the text of the problem is never shown. Nothing of a message is put in an error.
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport services/staffReadTransport.js
 */
export function createStaffSupportApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createStaffSupportApi needs a staff read transport.');
  const refuse = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
  const invalid = (cause) => new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
  return Object.freeze({
    /** @param {{ scope?: 'queue' | 'mine' | 'all', page?: number, pageSize?: number, signal?: AbortSignal }} [input] */
    async listCases({ scope = 'all', page = 1, pageSize = 20, signal } = {}) {
      if (!SCOPES.includes(scope)) throw refuse('scope is not queue, mine or all.');
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) throw refuse('page or pageSize is not valid.');
      const { data } = await transport.get('/staff/support/cases', { signal, query: { scope, page, pageSize } });
      try {
        return normalizeStaffCaseList(data, { scope, page, pageSize });
      } catch (cause) {
        throw invalid(cause);
      }
    },

    /** @param {{ caseId: number, signal?: AbortSignal }} input */
    async getCase({ caseId, signal } = {}) {
      if (!isCaseId(caseId)) throw refuse('caseId must be a positive whole number.');
      const { data } = await transport.get(`/staff/support/cases/${caseId}`, { signal });
      try {
        return normalizeStaffCaseDetail(data, caseId);
      } catch (cause) {
        throw invalid(cause);
      }
    },
  });
}
