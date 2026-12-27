import { http } from 'msw';
import { PREFERENCE_CATEGORIES, PREFERENCE_CHANNELS } from '../../utils/settingsContract.js';
import { apiPath, errorResponse, jsonResponse, fieldIssue, notFound, parseId, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';
import { changeSwitches, listDevices, listSwitches, readPreferences, renameDevice, revokeDevice, savePreferences } from '../settingsState.js';
import { ownerOf } from './owner.js';

const bodyOf = (request) => request.json().catch(() => null);
const onlyKeys = (body, keys) => body !== null && typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length > 0 && Object.keys(body).every((key) => keys.includes(key));
const bad = (field) => validationError([fieldIssue('body', field, 'INVALID_VALUE', `${field} is not valid.`)]);
const PREFERENCE_VALUES = {
  languageCode: (value) => ['id', 'en'].includes(value),
  theme: (value) => ['SYSTEM', 'LIGHT', 'DARK'].includes(value),
  hideBalances: (value) => typeof value === 'boolean',
  compactLayout: (value) => typeof value === 'boolean',
  textScale: (value) => typeof value === 'number' && value >= 0.85 && value <= 1.5,
};

/**
 * The account data of Settings (OpenAPI Devices, Notifications and Me, backend/docs/openapi.yaml read only; Batch 17d). GET /me is in handlers/user.js.
 *   GET  /api/v1/me/devices                       -> { data: [Device] }, the most recently used first (removed devices are not listed), stateful in memory (src/mocks/settingsState.js)
 *   POST /api/v1/me/devices/{id}/revoke           -> 200 { deviceId, status: REVOKED, sessionsEnded, currentSessionEnded } | 404 DEVICE_NOT_FOUND
 *   PATCH /api/v1/me/devices/{id} { label }       -> 200 Device | 404 DEVICE_NOT_FOUND
 *   GET and PUT /api/v1/me/notification-preferences -> { data: [NotificationPreference] } | 409 NOTIFICATION_REQUIRED, per customer
 *   GET and PUT /api/v1/me/preferences            -> Preferences (the defaults until something is saved), per customer
 *   GET and POST /api/v1/me/consents are in handlers/consents.js (Batch 18c: per user; before 18c the GET was here, read only)
 * The writes are not trading and take no Idempotency-Key (the contract has none); they are named in src/mocks/architecture.test.js. The scenarios of the domain "settings" apply to all but /me/preferences, which every page reads (an error scenario refuses the writes;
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
    withScenario('settings', ({ request, empty }) => jsonResponse({ data: empty ? [] : listSwitches(ownerOf(request)) })),
  ),

  http.put(
    apiPath('/me/notification-preferences'),
    withScenario('settings', async ({ request }) => {
      const body = await bodyOf(request);
      const valid = (row) => onlyKeys(row, ['category', 'channel', 'enabled']) && PREFERENCE_CATEGORIES.includes(row.category) && PREFERENCE_CHANNELS.includes(row.channel) && typeof row.enabled === 'boolean';
      if (!onlyKeys(body, ['preferences']) || !Array.isArray(body.preferences) || body.preferences.length === 0 || !body.preferences.every(valid)) return bad('preferences');
      const result = changeSwitches(ownerOf(request), body.preferences);
      if (result.problem) return errorResponse({ status: result.problem === 'NOTIFICATION_REQUIRED' ? 409 : 400, code: result.problem, message: 'The switch can not be changed.' });
      return jsonResponse({ data: result.rows });
    }),
  ),

  http.patch(
    apiPath('/me/devices/:deviceId'),
    withScenario('settings', async ({ params, request }) => {
      const body = await bodyOf(request);
      if (!onlyKeys(body, ['label']) || typeof body.label !== 'string' || body.label.trim() === '' || body.label.length > 60) return bad('label');
      const device = renameDevice(parseId(params.deviceId), body.label);
      return device ? jsonResponse(device) : notFound('DEVICE_NOT_FOUND', 'The device was not found.');
    }),
  ),

  http.get(apiPath('/me/preferences'), ({ request }) => jsonResponse(readPreferences(ownerOf(request)))),
  http.put(apiPath('/me/preferences'), async ({ request }) => {
    const body = await bodyOf(request);
    if (!onlyKeys(body, Object.keys(PREFERENCE_VALUES)) || Object.keys(body).some((key) => !PREFERENCE_VALUES[key](body[key]))) return bad('preferences');
    return jsonResponse(savePreferences(ownerOf(request), body));
  }),
];
