import { AppError, ERROR_CODES } from './appError.js';
import { ATTACHMENT_TYPES, isModerationId, normalizeQueue, normalizeRestrictionList, normalizeRevision } from '../utils/staffModerationContract.js';

/**
 * The four READS of Staff Moderation (Batch 21e) on the staff read transport (staffReadTransport.js): the queue, one revision, the restrictions of one user and one attachment as a file. Each makes ONE GET, nothing is kept, nothing is polled.
 * It does NOT use the customer Community reads (they never answer a report, a flag or a moderator's reason). A failure of the transport is passed on as its AppError (a 403 stays a 403 for the screen to word, a 404 too); an answer that is not
 * what the contract promises is INVALID_RESPONSE and the text of the problem is never shown. Nothing a person wrote is put in an error.
 *
 * THE FILE: the backend serves only a CLEAN file, always as a download, with its own Content-Type and a locked-down policy; the app never shows it inside the page. This function hands back the Blob only when its type is one of the four the
 * community accepts (PNG, JPEG, WebP, PDF), it is not empty, and, when the server sent its SHA-256 and the browser can compute one, they agree. The file name is the app's own (never the server's), and its extension follows the checked type.
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown, headers?: Headers }> }} transport services/staffReadTransport.js
 */
const EXTENSIONS = Object.freeze({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'application/pdf': 'pdf' });

export function createStaffModerationApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createStaffModerationApi needs a staff read transport.');
  const refuse = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
  const invalid = (message, cause) => new AppError(message ?? 'The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
  return Object.freeze({
    /** @param {{ page?: number, pageSize?: number, signal?: AbortSignal }} [input] */
    async listQueue({ page = 1, pageSize = 20, signal } = {}) {
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) throw refuse('page or pageSize is not valid.');
      const { data } = await transport.get('/staff/moderation/queue', { signal, query: { page, pageSize } });
      try {
        return normalizeQueue(data, { page, pageSize });
      } catch (cause) {
        throw invalid(undefined, cause);
      }
    },

    /** @param {{ postRevisionId: number, signal?: AbortSignal }} input */
    async getRevision({ postRevisionId, signal } = {}) {
      if (!isModerationId(postRevisionId)) throw refuse('postRevisionId must be a positive whole number.');
      const { data } = await transport.get(`/staff/moderation/revisions/${postRevisionId}`, { signal });
      try {
        return normalizeRevision(data, postRevisionId);
      } catch (cause) {
        throw invalid(undefined, cause);
      }
    },

    /** @param {{ userId: number, signal?: AbortSignal }} input */
    async listRestrictions({ userId, signal } = {}) {
      if (!isModerationId(userId)) throw refuse('userId must be a positive whole number.');
      const { data } = await transport.get(`/staff/moderation/users/${userId}/restrictions`, { signal });
      try {
        return normalizeRestrictionList(data, userId);
      } catch (cause) {
        throw invalid(undefined, cause);
      }
    },

    /** @param {{ postRevisionId: number, attachmentId: number, signal?: AbortSignal }} input @returns {Promise<{ blob: Blob, filename: string, type: string }>} */
    async downloadAttachment({ postRevisionId, attachmentId, signal } = {}) {
      if (!isModerationId(postRevisionId) || !isModerationId(attachmentId)) throw refuse('The revision and the attachment must be positive whole numbers.');
      const result = await transport.get(`/staff/moderation/revisions/${postRevisionId}/attachments/${attachmentId}`, { signal });
      const type = String(result.headers?.get?.('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
      const blob = result.data;
      if (!ATTACHMENT_TYPES.includes(type)) throw invalid('The file is not of a type that is shown for review.');
      if (Object.prototype.toString.call(blob) !== '[object Blob]' || !(blob.size > 0)) throw invalid('The file is empty or is not a file.');
      const served = String(result.headers?.get?.('X-Document-SHA256') ?? '').trim().toLowerCase();
      if (served !== '') {
        if (!/^[0-9a-f]{64}$/.test(served)) throw invalid('The file fingerprint is not readable.');
        if (globalThis.crypto?.subtle && typeof blob.arrayBuffer === 'function') {
          const digest = [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
          if (digest !== served) throw invalid('The file does not match its fingerprint.');
        }
      }
      return { blob, type, filename: `BIONS-lampiran-${postRevisionId}-${attachmentId}.${EXTENSIONS[type]}` };
    },
  });
}
