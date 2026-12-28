import { AppError, ERROR_CODES } from './appError.js';
import { isValidId } from '../utils/identifiers.js';
import { isOutboxEventId, isServiceCode } from '../utils/staffOpsContract.js';

/**
 * The ten Staff Ops writes as functions, on the Staff Ops write transport (staffOpsWriteTransport.js). Every function needs the `generation` the screen started under. Nothing is sent twice by this file, it does not touch the
 * authentication state, it reads nothing and it never decides that a write that was not answered "did not happen": the screen reads the queue or the switches again (a read that sends nothing) and says it can not be sure.
 *
 *   changeServiceControl   PUT  /staff/ops/service-controls/{serviceCode}   -> the switch the server now holds
 *   replayOutboxEvent      POST /staff/ops/outbox/{outboxEventId}/replay    -> the event, now RETRY
 *   revokeRole             POST /staff/users/{userId}/roles/{userRoleId}/revoke
 *   setUserStatus          PUT  /staff/users/{userId}/status                -> the user, suspended or active
 *   endSessions            POST /staff/users/{userId}/sessions/revoke       -> how many sessions ended
 *   openIncident           POST /staff/ops/incidents                        -> the incident
 *   addIncidentStep        POST /staff/ops/incidents/{incidentId}/events    -> the incident with the step
 *   switchAssistant        PUT  /staff/ai/capabilities/EDUCATION            -> the learning assistant
 *   approveAssistant       POST /staff/ai/capabilities/EDUCATION/approval   -> the learning assistant
 *   approveLegalText       POST /staff/legal/approval                       -> the terms customers see from now on
 *
 * @param {{ request: Function }} writeTransport
 */
export function createStaffOpsWriteApi({ writeTransport } = {}) {
  if (!writeTransport || typeof writeTransport.request !== 'function') throw new TypeError('createStaffOpsWriteApi needs the write transport.');
  const refuse = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
  const write = async (method, path, body, { generation, signal }) => (await writeTransport.request(method, path, { body, generation, ...(signal === undefined ? {} : { signal }) })).data;
  return Object.freeze({
    /** @param {{ serviceCode: string, action: 'ENABLE' | 'DISABLE', reason: string, expiresAt?: string, incidentId?: number, generation: number, signal?: AbortSignal }} input */
    async changeServiceControl({ serviceCode, action, reason, expiresAt, incidentId, generation, signal } = {}) {
      if (!isServiceCode(serviceCode)) throw refuse('serviceCode is not one of the six services.');
      const body = { action, reason, ...(expiresAt === undefined || expiresAt === null ? {} : { expiresAt }), ...(incidentId === undefined ? {} : { incidentId }) };
      return write('PUT', `/staff/ops/service-controls/${serviceCode}`, body, { generation, signal });
    },

    /** @param {{ outboxEventId: number, reason: string, generation: number, signal?: AbortSignal }} input */
    async replayOutboxEvent({ outboxEventId, reason, generation, signal } = {}) {
      if (!isOutboxEventId(outboxEventId)) throw refuse('outboxEventId must be a positive whole number.');
      return write('POST', `/staff/ops/outbox/${outboxEventId}/replay`, { reason }, { generation, signal });
    },

    /** @param {{ userId: number, userRoleId: number, reason: string, generation: number }} input */
    async revokeRole({ userId, userRoleId, reason, ...options } = {}) {
      if (!isValidId(userId) || !isValidId(userRoleId)) throw refuse('userId and userRoleId must be positive whole numbers.');
      return write('POST', `/staff/users/${userId}/roles/${userRoleId}/revoke`, { reason }, options);
    },

    /** @param {{ userId: number, status: 'SUSPENDED' | 'ACTIVE', reason: string, generation: number }} input */
    async setUserStatus({ userId, status, reason, ...options } = {}) {
      if (!isValidId(userId)) throw refuse('userId must be a positive whole number.');
      return write('PUT', `/staff/users/${userId}/status`, { status, reason }, options);
    },

    /** @param {{ userId: number, reason: string, generation: number }} input */
    async endSessions({ userId, reason, ...options } = {}) {
      if (!isValidId(userId)) throw refuse('userId must be a positive whole number.');
      return write('POST', `/staff/users/${userId}/sessions/revoke`, { reason }, options);
    },

    /** @param {{ severity: string, serviceCode: string, summary: string, generation: number }} input */
    openIncident: async ({ severity, serviceCode, summary, ...options } = {}) => write('POST', '/staff/ops/incidents', { severity, serviceCode, summary }, options),

    /** @param {{ incidentId: number, eventType: string, detail: string, generation: number }} input */
    async addIncidentStep({ incidentId, eventType, detail, ...options } = {}) {
      if (!isValidId(incidentId)) throw refuse('incidentId must be a positive whole number.');
      return write('POST', `/staff/ops/incidents/${incidentId}/events`, { eventType, detail }, options);
    },

    /** @param {{ action: 'ENABLE' | 'DISABLE', reason: string, generation: number }} input */
    switchAssistant: async ({ action, reason, ...options } = {}) => write('PUT', '/staff/ai/capabilities/EDUCATION', { action, reason }, options),

    /** @param {{ reason: string, generation: number }} input */
    approveAssistant: async ({ reason, ...options } = {}) => write('POST', '/staff/ai/capabilities/EDUCATION/approval', { reason }, options),

    /** @param {{ textSha256: string, reason: string, generation: number }} input `textSha256` names the text the admin read */
    approveLegalText: async ({ textSha256, reason, ...options } = {}) => write('POST', '/staff/legal/approval', { textSha256, reason }, options),
  });
}
