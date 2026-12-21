import { AppError, ERROR_CODES } from './appError.js';
import { isModerationId } from '../utils/staffModerationContract.js';

/**
 * The three Staff Moderation writes of Batch 21e as functions, on the Staff Moderation write transport (staffModerationWriteTransport.js). Every function needs the `generation` the screen started under. Nothing is sent twice by this file,
 * it does not touch the authentication state and it never decides that a write that was not answered "did not happen": the screen reads again (a read that sends nothing) and says it can not be sure.
 *
 *   decide              POST /staff/moderation/revisions/{postRevisionId}/actions   -> the decision (with the restriction it granted, for RESTRICT)
 *   grantRestriction    POST /staff/moderation/users/{userId}/restrictions          -> the restriction
 *   revokeRestriction   POST /staff/moderation/restrictions/{restrictionId}/revoke  -> the restriction, now ended
 *
 * @param {{ request: Function }} writeTransport
 */
export function createStaffModerationWriteApi({ writeTransport } = {}) {
  if (!writeTransport || typeof writeTransport.request !== 'function') throw new TypeError('createStaffModerationWriteApi needs the write transport.');
  const refuse = (what) => Promise.reject(new AppError(`${what} must be a positive whole number.`, { code: ERROR_CODES.INVALID_REQUEST }));
  const send = (path, body, generation, signal) => writeTransport.request('POST', path, { body, generation, ...(signal === undefined ? {} : { signal }) }).then((result) => result.data);
  return Object.freeze({
    /** @param {{ postRevisionId: number, action: string, reason: string, reportId?: number, restriction?: { scope: string, durationDays?: number | null }, generation: number, signal?: AbortSignal }} input */
    decide({ postRevisionId, action, reason, reportId, restriction, generation, signal } = {}) {
      if (!isModerationId(postRevisionId)) return refuse('postRevisionId');
      return send(`/staff/moderation/revisions/${postRevisionId}/actions`, { action, reason, ...(reportId === undefined ? {} : { reportId }), ...(restriction === undefined ? {} : { restriction }) }, generation, signal);
    },
    /** @param {{ userId: number, scope: string, reason: string, durationDays?: number | null, generation: number, signal?: AbortSignal }} input */
    grantRestriction({ userId, scope, reason, durationDays, generation, signal } = {}) {
      if (!isModerationId(userId)) return refuse('userId');
      return send(`/staff/moderation/users/${userId}/restrictions`, { scope, reason, ...(durationDays === undefined || durationDays === null ? {} : { durationDays }) }, generation, signal);
    },
    /** @param {{ restrictionId: number, reason: string, generation: number, signal?: AbortSignal }} input */
    revokeRestriction({ restrictionId, reason, generation, signal } = {}) {
      if (!isModerationId(restrictionId)) return refuse('restrictionId');
      return send(`/staff/moderation/restrictions/${restrictionId}/revoke`, { reason }, generation, signal);
    },
  });
}
