import { AppError, ERROR_CODES } from './appError.js';
import { isCaseId } from '../utils/staffSupportContract.js';

/**
 * The three Staff Support writes of Batch 21d as functions, on the Staff Support write transport (staffSupportWriteTransport.js). Every function needs the `generation` the screen started under. Nothing is sent twice by this file, it does
 * not touch the authentication state and it never decides that a write that was not answered "did not happen": the screen reads the case again (a read that sends nothing) and says it can not be sure.
 *
 *   assignCase    POST /staff/support/cases/{caseId}/assign     -> the case, ASSIGNED, with its messages
 *   postMessage   POST /staff/support/cases/{caseId}/messages   -> the case with all its messages, the new one last  (visibility CUSTOMER or INTERNAL)
 *   resolveCase   POST /staff/support/cases/{caseId}/resolve    -> the case, RESOLVED; the note is a customer-visible message
 *
 * @param {{ request: Function }} writeTransport
 */
export function createStaffSupportWriteApi({ writeTransport } = {}) {
  if (!writeTransport || typeof writeTransport.request !== 'function') throw new TypeError('createStaffSupportWriteApi needs the write transport.');
  const refuse = () => new AppError('caseId must be a positive whole number.', { code: ERROR_CODES.INVALID_REQUEST });
  const send = (caseId, action, body, generation, signal) => writeTransport.request('POST', `/staff/support/cases/${caseId}/${action}`, { body, generation, ...(signal === undefined ? {} : { signal }) }).then((result) => result.data);
  return Object.freeze({
    /** @param {{ caseId: number, generation: number, signal?: AbortSignal }} input */
    assignCase({ caseId, generation, signal } = {}) {
      if (!isCaseId(caseId)) return Promise.reject(refuse());
      return send(caseId, 'assign', undefined, generation, signal);
    },
    /** @param {{ caseId: number, body: string, visibility: 'CUSTOMER' | 'INTERNAL', generation: number, signal?: AbortSignal }} input */
    postMessage({ caseId, body, visibility, generation, signal } = {}) {
      if (!isCaseId(caseId)) return Promise.reject(refuse());
      return send(caseId, 'messages', { body, visibility }, generation, signal);
    },
    /** @param {{ caseId: number, note: string, generation: number, signal?: AbortSignal }} input */
    resolveCase({ caseId, note, generation, signal } = {}) {
      if (!isCaseId(caseId)) return Promise.reject(refuse());
      return send(caseId, 'resolve', { note }, generation, signal);
    },
  });
}
