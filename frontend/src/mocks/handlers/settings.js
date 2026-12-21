import { http } from 'msw';
import { notificationPreferences } from '../data/index.js';
import { apiPath, jsonResponse, fieldIssue, notFound, parseId, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';
import { listDevices, revokeDevice } from '../settingsState.js';

/**
 * The account data of Settings (OpenAPI Devices, Notifications and Me, backend/docs/openapi.yaml read only; Batch 17d). GET /me is in handlers/user.js.
 *   GET  /api/v1/me/devices                       -> { data: [Device] }, the most recently used first (removed devices are not listed), stateful in memory (src/mocks/settingsState.js)
 *   POST /api/v1/me/devices/{id}/revoke           -> 200 { deviceId, status: REVOKED, sessionsEnded, currentSessionEnded } | 404 DEVICE_NOT_FOUND
 *   GET  /api/v1/me/notification-preferences      -> { data: [NotificationPreference] }  (read only; there is NO PUT handler on purpose: K6)
 *   GET and POST /api/v1/me/consents are in handlers/consents.js (Batch 18c: per user; before 18c the GET was here, read only)
 * The one POST is not trading and takes no Idempotency-Key (the contract has none); it is named in src/mocks/architecture.test.js. The scenarios of the domain "settings" apply to all four (an error scenario refuses the revoke;
 * nothing changes). ASUMSI: the "issue" names of a 400 are invented, as everywhere in this mock layer.
 */
export const settingsHandlers = [
  http.get(
    apiPath('/me/devices'),
    withScenario('settings', ({ empty }) => jsonResponse({ data: empty ? [] : listDevices() })),
  ),

  http.post(
    apiPath('/me/devices/:deviceId/revoke'),
    withScenario('settings', ({ params }) => {
      const deviceId = parseId(params.deviceId);
      if (deviceId === null) return validationError([fieldIssue('params', 'deviceId', 'INVALID_ID', 'deviceId must be a positive whole number.')]);
      const answer = revokeDevice(deviceId);
      return answer ? jsonResponse(answer) : notFound('DEVICE_NOT_FOUND', 'The device was not found.');
    }),
  ),

  http.get(
    apiPath('/me/notification-preferences'),
    withScenario('settings', ({ empty }) => jsonResponse({ data: empty ? [] : structuredClone(notificationPreferences) })),
  ),

];
