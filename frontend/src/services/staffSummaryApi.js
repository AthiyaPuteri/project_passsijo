import { AppError, ERROR_CODES } from './appError.js';
import { normalizeOpsAttention } from '../utils/staffContract.js';

/**
 * What the staff landing page reads (Batch 21b): the "needs attention" list of GET /staff/ops/status, through the staff read transport. One read, nothing kept. A failure is the transport's AppError (a 403 ROLE_REQUIRED or
 * MFA_REQUIRED stays a 403 for the screen to word); an answer that is not what the contract promises is INVALID_RESPONSE.
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport services/staffReadTransport.js
 */
export function createStaffSummaryApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createStaffSummaryApi needs a staff read transport.');
  return Object.freeze({
    async getAttention({ signal } = {}) {
      const { data } = await transport.get('/staff/ops/status', { signal });
      try {
        return normalizeOpsAttention(data);
      } catch (cause) {
        throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
      }
    },
  });
}
