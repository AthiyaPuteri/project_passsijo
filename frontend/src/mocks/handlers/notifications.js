import { http } from 'msw';
import { apiPath, fieldIssue, jsonResponse, notFound, parseId, readPagination, validationError } from '../http.js';
import { listNotifications, markAllNotificationsRead, markNotificationRead } from '../notificationState.js';
import { withScenario } from '../scenarios.js';

/**
 * The notifications of the customer (OpenAPI Notifications, backend/docs/openapi.yaml read only), stateful in memory (src/mocks/notificationState.js):
 *   GET  /api/v1/notifications[?unreadOnly&page&pageSize]   -> { data: [Notification], page, pageSize, total, unreadCount }, newest first
 *   POST /api/v1/notifications/{id}/read                     -> 200 Notification (reading it again keeps the first read time) | 404 NOTIFICATION_NOT_FOUND
 *   POST /api/v1/notifications/read-all                      -> 200 { updated }
 * The two POSTs are the only non-GET handlers of this file; they are not trading, take no Idempotency-Key (the contract has none) and are named in src/mocks/architecture.test.js. The scenarios of the domain
 * "notifications" apply to them too (an error scenario refuses them; nothing changes). ASUMSI: the "issue" names of a 400 are invented, as everywhere in this mock layer. The real server may differ in what it
 * returns for a body or a query the contract does not describe.
 */
export const notificationHandlers = [
  http.get(
    apiPath('/notifications'),
    withScenario('notifications', ({ request, empty }) => {
      const search = new URL(request.url).searchParams;
      const rawUnread = search.get('unreadOnly');
      if (rawUnread !== null && rawUnread !== 'true' && rawUnread !== 'false') return validationError([fieldIssue('query', 'unreadOnly', 'INVALID_VALUE', 'unreadOnly must be true or false.')]);
      const pagination = readPagination(search);
      if (pagination.details) return validationError(pagination.details);
      const answer = listNotifications({ unreadOnly: rawUnread === 'true', ...pagination });
      return jsonResponse(empty ? { data: [], page: pagination.page, pageSize: pagination.pageSize, total: 0, unreadCount: 0 } : answer);
    }),
  ),

  // read-all is registered BEFORE the id route so "read-all" is never read as an id
  http.post(
    apiPath('/notifications/read-all'),
    withScenario('notifications', () => jsonResponse({ updated: markAllNotificationsRead() })),
  ),

  http.post(
    apiPath('/notifications/:notificationId/read'),
    withScenario('notifications', ({ params }) => {
      const notificationId = parseId(params.notificationId);
      if (notificationId === null) return validationError([fieldIssue('params', 'notificationId', 'INVALID_ID', 'notificationId must be a positive whole number.')]);
      const found = markNotificationRead(notificationId);
      return found ? jsonResponse(found) : notFound('NOTIFICATION_NOT_FOUND', 'The notification was not found.');
    }),
  ),
];
