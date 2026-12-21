import { AppError, ERROR_CODES } from './appError.js';
import { isOutboxEventId, isServiceCode } from '../utils/staffOpsContract.js';

/**
 * The two Staff Ops writes of Batch 21c as functions, on the Staff Ops write transport (staffOpsWriteTransport.js). Every function needs the `generation` the screen started under. Nothing is sent twice by this file, it does not touch the
 * authentication state, it reads nothing and it never decides that a write that was not answered "did not happen": the screen reads the queue or the switches again (a read that sends nothing) and says it can not be sure.
 *
 *   changeServiceControl   PUT  /staff/ops/service-controls/{serviceCode}   -> the switch the server now holds
 *   replayOutboxEvent      POST /staff/ops/outbox/{outboxEventId}/replay    -> the event, now RETRY
 *
 * @param {{ request: Function }} writeTransport
 */
export function createStaffOpsWriteApi({ writeTransport } = {}) {
  if (!writeTransport || typeof writeTransport.request !== 'function') throw new TypeError('createStaffOpsWriteApi needs the write transport.');
  const refuse = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
  return Object.freeze({
    /** @param {{ serviceCode: string, action: 'ENABLE' | 'DISABLE', reason: string, expiresAt?: string, generation: number, signal?: AbortSignal }} input */
    async changeServiceControl({ serviceCode, action, reason, expiresAt, generation, signal } = {}) {
      if (!isServiceCode(serviceCode)) throw refuse('serviceCode is not one of the six services.');
      const body = { action, reason, ...(expiresAt === undefined || expiresAt === null ? {} : { expiresAt }) };
      const result = await writeTransport.request('PUT', `/staff/ops/service-controls/${serviceCode}`, { body, generation, ...(signal === undefined ? {} : { signal }) });
      return result.data;
    },

    /** @param {{ outboxEventId: number, reason: string, generation: number, signal?: AbortSignal }} input */
    async replayOutboxEvent({ outboxEventId, reason, generation, signal } = {}) {
      if (!isOutboxEventId(outboxEventId)) throw refuse('outboxEventId must be a positive whole number.');
      const result = await writeTransport.request('POST', `/staff/ops/outbox/${outboxEventId}/replay`, { body: { reason }, generation, ...(signal === undefined ? {} : { signal }) });
      return result.data;
    },
  });
}
