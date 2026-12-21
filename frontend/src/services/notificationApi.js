import { AppError, ERROR_CODES } from './appError.js';
import { normalizeNotificationPage } from '../utils/notificationContract.js';

/**
 * The READ service of the notifications (Batch 17c; OpenAPI `GET /api/v1/notifications`: unreadOnly, page, pageSize; answer { data, page, pageSize, total, unreadCount }), on the read transport: it can not write. The changes
 * (mark one, mark all as read) are the non-trading write API of Batch 17a (services/accountWriteSetup.js), not this file.
 *
 * `unreadCount` is ALL of the user's unread notifications, not only this page (OpenAPI). The answer must be the page that was asked for: an answer for another page is INVALID_RESPONSE. Nothing is kept: no cache, no store, no timer.
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport the read transport (services/readTransport.js)
 */
export function createNotificationApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createNotificationApi needs a read transport.');
  return Object.freeze({
    /** @returns {Promise<ReturnType<typeof normalizeNotificationPage>>} */
    async listNotifications({ unreadOnly = false, page = 1, pageSize = 20, signal } = {}) {
      const query = { page, pageSize };
      if (unreadOnly) query.unreadOnly = true;
      const { data } = await transport.get('/notifications', { signal, query });
      try {
        const answer = normalizeNotificationPage(data);
        if (answer.page !== page) throw new TypeError('The answer is about another page.');
        return answer;
      } catch (cause) {
        throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
      }
    },
  });
}
