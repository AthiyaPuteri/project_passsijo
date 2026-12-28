import { AppError, ERROR_CODES } from './appError.js';
import { normalizeAssistants, normalizeAuditEvents, normalizeIncident, normalizeIncidents, normalizeRoleGrants, normalizeStaffUser } from '../utils/staffConsoleContract.js';
import { normalizeStaffLegalText } from '../utils/legalContract.js';
import { normalizeDeadOutbox, normalizeOpsStatus, normalizeServiceControls } from '../utils/staffOpsContract.js';

/**
 * The READS of Staff Operations on the staff read transport (staffReadTransport.js): the six service switches, the operations status, the dead outbox queue, the audit log, the role grants, one user account, the incidents, the learning assistant and the terms. Each makes ONE GET, nothing is kept, nothing is polled.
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
    /** @param {{ page?: number, pageSize?: number, action?: string, from?: string, to?: string, signal?: AbortSignal }} [input] a filter left empty is not sent */
    listAuditEvents: ({ page = 1, pageSize = 20, action, from, to, signal } = {}) => read('/staff/audit-events', normalizeAuditEvents, { signal, query: { page, pageSize, ...(action ? { action } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) } }),
    listRoleGrants: ({ page = 1, pageSize = 20, signal } = {}) => read('/staff/role-grants', normalizeRoleGrants, { signal, query: { page, pageSize } }),
    getUser: ({ username, signal } = {}) => read('/staff/users', normalizeStaffUser, { signal, query: { username } }),
    listIncidents: ({ openOnly = false, signal } = {}) => read('/staff/ops/incidents', normalizeIncidents, { signal, query: { openOnly: String(openOnly) } }),
    getIncident: ({ incidentId, signal } = {}) => read(`/staff/ops/incidents/${incidentId}`, normalizeIncident, { signal }),
    getAssistant: ({ signal } = {}) => read('/staff/ai/capabilities', normalizeAssistants, { signal }),
    getLegalText: ({ signal } = {}) => read('/staff/legal', normalizeStaffLegalText, { signal }),
  });
}
