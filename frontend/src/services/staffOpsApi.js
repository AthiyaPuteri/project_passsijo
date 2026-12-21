import { AppError, ERROR_CODES } from './appError.js';
import { normalizeDeadOutbox, normalizeOpsStatus, normalizeServiceControls } from '../utils/staffOpsContract.js';

/**
 * The three READS of Staff Operations (Batch 21c) on the staff read transport (staffReadTransport.js): the six service switches, the operations status and the dead outbox queue. Each makes ONE GET, nothing is kept, nothing is polled.
 * A failure of the transport is passed on as its AppError (a 403 ROLE_REQUIRED or MFA_REQUIRED stays a 403 for the screen to word); an answer that is not what the contract promises is INVALID_RESPONSE, and the text of the problem is
 * never shown. The payload of an outbox event is not in the contract and is not read.
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport services/staffReadTransport.js
 */
export function createStaffOpsApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createStaffOpsApi needs a staff read transport.');
  const invalid = (cause) => new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
  const read = async (path, normalize, options) => {
    const { data } = await transport.get(path, options);
    try {
      return normalize(data);
    } catch (cause) {
      throw invalid(cause);
    }
  };
  return Object.freeze({
    /** @returns {Promise<Array<{ serviceCode: string, enabled: boolean, lastChange: object | null }>>} */
    getServiceControls: ({ signal } = {}) => read('/staff/ops/service-controls', normalizeServiceControls, { signal }),
    getOpsStatus: ({ signal } = {}) => read('/staff/ops/status', normalizeOpsStatus, { signal }),
    /** @param {{ page?: number, pageSize?: number, signal?: AbortSignal }} [input] */
    listDeadOutbox: ({ page = 1, pageSize = 20, signal } = {}) => read('/staff/ops/outbox/dead', normalizeDeadOutbox, { signal, query: { page, pageSize } }),
  });
}
