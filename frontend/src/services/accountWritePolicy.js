import { normalizeDevices } from '../utils/deviceContract.js';
import { normalizeDocument } from '../utils/documentContract.js';
import { isValidId } from '../utils/identifiers.js';
import { PASSWORD_MAX_CHARACTERS, passwordProblem } from '../utils/registerContract.js';
import {
  CONSENT_PURPOSES, PREFERENCE_CATEGORIES, PREFERENCE_CHANNELS, PREFERENCE_LANGUAGES, PREFERENCE_THEMES, normalizeConsents, normalizeNotificationPreferences, normalizePreferences,
} from '../utils/settingsContract.js';

/**
 * The method and path ALLOWLIST of the non-trading write transport (Batch 17a). Everything not listed here is refused and nothing is sent.
 * Source: backend/docs/openapi.yaml (read only). Every operation below was read there; none of them takes an Idempotency-Key.
 *
 *   createWatchlist         POST   /watchlists                                   body { name: 1..80 }      201 Watchlist        (409 WATCHLIST_NAME_TAKEN | WATCHLIST_LIMIT_REACHED)
 *   addWatchlistItem        POST   /watchlists/{watchlistId}/items               body { instrumentId }     201 added | 200 already there, WatchlistItem   (404, 409 WATCHLIST_FULL)
 *   removeWatchlistItem     DELETE /watchlists/{watchlistId}/items/{instrumentId}                          204 (also when it was not in the list)
 *   markNotificationRead    POST   /notifications/{notificationId}/read          no body                   200 Notification
 *   markAllNotificationsRead POST  /notifications/read-all                       no body                   200 { updated }
 *   revokeDevice            POST   /me/devices/{deviceId}/revoke                 no body                   200 { deviceId, status: REVOKED, sessionsEnded, currentSessionEnded }
 *   deleteWatchlist         DELETE /watchlists/{watchlistId}                                               204: the list and its items
 *   renameDevice            PATCH  /me/devices/{deviceId}                        body { label: 1..60 }     200 Device
 *   changeNotifications     PUT    /me/notification-preferences                  body { preferences: [{ category, channel, enabled }] }   200 the full list   (409 NOTIFICATION_REQUIRED)
 *   decideConsent           POST   /me/consents                                  body { purposeCode, version, action: GRANT | REVOKE }    201 | 200 Consent   (409 POLICY_VERSION_OUTDATED)
 *   savePreferences         PUT    /me/preferences                               the changed ones of { languageCode, theme, hideBalances, compactLayout }   200 Preferences
 *   requestStatement        POST   /accounts/{accountId}/statements              body { month, paperRunId } 202 asked | 200 there already, Document   (409 PERIOD_NOT_FINISHED | PERIOD_OUTSIDE_RUN)
 *   changePassword          POST   /auth/password                                body { currentPassword, newPassword }   204: every other session ended   (403 CURRENT_PASSWORD_WRONG; 400: the rules of a password)
 *
 * Not here on purpose: the terms (services/onboardingWritePolicy.js records those, where their text is read), push registration (the mobile app), and every trading, run and funding call. The list is closed: a new operation is a new, reviewed line here and a test.
 *
 * `parse(answer, input)` checks that the answer is about what was asked; it throws a TypeError when it is not (the transport turns that into an
 * INVALID_RESPONSE with an uncertain outcome: the server may have done it). `input` carries the ids read from the path and the body that was sent.
 *
 * No React, no store, no network.
 */

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasOnly = (value, keys) => isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
const ID = '([1-9][0-9]{0,15})';
const wrong = (message) => {
  throw new TypeError(message);
};
const pathId = (text) => {
  const id = Number(text);
  return isValidId(id) ? id : null;
};

const NO_BODY = (body) => body === undefined;
const isText = (value, max) => typeof value === 'string' && value.trim() !== '' && value.length <= max;
const isSwitch = (value) => hasOnly(value, ['category', 'channel', 'enabled']) && PREFERENCE_CATEGORIES.includes(value.category) && PREFERENCE_CHANNELS.includes(value.channel) && typeof value.enabled === 'boolean';
const PREFERENCES = { languageCode: (value) => PREFERENCE_LANGUAGES.includes(value), theme: (value) => PREFERENCE_THEMES.includes(value), hideBalances: (value) => typeof value === 'boolean', compactLayout: (value) => typeof value === 'boolean' };

export const WRITE_OPERATIONS = Object.freeze([
  Object.freeze({
    name: 'createWatchlist',
    method: 'POST',
    pattern: /^\/watchlists$/,
    ids: () => ({}),
    validBody: (body) => hasOnly(body, ['name']) && typeof body.name === 'string' && body.name.trim() !== '' && body.name.length <= 80,
    statuses: [201],
    parse: (answer, { body }) => {
      const data = answer.data;
      if (!isObject(data) || !isValidId(data.watchlistId) || typeof data.name !== 'string') wrong('the answer is not a Watchlist');
      if (data.name !== body.name) wrong('the answer is about another watchlist');
      return { watchlistId: data.watchlistId, name: data.name };
    },
  }),
  Object.freeze({
    name: 'addWatchlistItem',
    method: 'POST',
    pattern: new RegExp(`^/watchlists/${ID}/items$`),
    ids: (match) => ({ watchlistId: pathId(match[1]) }),
    validBody: (body) => hasOnly(body, ['instrumentId']) && isValidId(body.instrumentId),
    statuses: [200, 201],
    parse: (answer, { body }) => {
      const data = answer.data;
      if (!isObject(data) || !isValidId(data.instrumentId)) wrong('the answer is not a WatchlistItem');
      if (data.instrumentId !== body.instrumentId) wrong('the answer is about another instrument');
      return { instrumentId: data.instrumentId, alreadyThere: answer.status === 200 };
    },
  }),
  Object.freeze({
    name: 'removeWatchlistItem',
    method: 'DELETE',
    pattern: new RegExp(`^/watchlists/${ID}/items/${ID}$`),
    ids: (match) => ({ watchlistId: pathId(match[1]), instrumentId: pathId(match[2]) }),
    validBody: NO_BODY,
    statuses: [204],
    parse: (answer) => {
      if (answer.data !== null && answer.data !== undefined) wrong('a 204 must have no body');
      return { removed: true };
    },
  }),
  Object.freeze({
    name: 'markNotificationRead',
    method: 'POST',
    pattern: new RegExp(`^/notifications/${ID}/read$`),
    ids: (match) => ({ notificationId: pathId(match[1]) }),
    validBody: NO_BODY,
    statuses: [200],
    parse: (answer, { ids }) => {
      const data = answer.data;
      if (!isObject(data) || !isValidId(data.notificationId)) wrong('the answer is not a Notification');
      if (data.notificationId !== ids.notificationId) wrong('the answer is about another notification');
      if (data.readAt !== null && typeof data.readAt !== 'string') wrong('readAt must be text or null');
      return { notificationId: data.notificationId, readAt: data.readAt };
    },
  }),
  Object.freeze({
    name: 'markAllNotificationsRead',
    method: 'POST',
    pattern: /^\/notifications\/read-all$/,
    ids: () => ({}),
    validBody: NO_BODY,
    statuses: [200],
    parse: (answer) => {
      const data = answer.data;
      if (!isObject(data) || !Number.isSafeInteger(data.updated) || data.updated < 0) wrong('updated must be a whole number');
      return { updated: data.updated };
    },
  }),
  Object.freeze({
    name: 'revokeDevice',
    method: 'POST',
    pattern: new RegExp(`^/me/devices/${ID}/revoke$`),
    ids: (match) => ({ deviceId: pathId(match[1]) }),
    validBody: NO_BODY,
    statuses: [200],
    parse: (answer, { ids }) => {
      const data = answer.data;
      if (!isObject(data) || !isValidId(data.deviceId)) wrong('the answer is not a device removal');
      if (data.deviceId !== ids.deviceId) wrong('the answer is about another device');
      if (data.status !== 'REVOKED') wrong('the device is not REVOKED');
      if (!Number.isSafeInteger(data.sessionsEnded) || data.sessionsEnded < 0) wrong('sessionsEnded must be a whole number');
      if (typeof data.currentSessionEnded !== 'boolean') wrong('currentSessionEnded must be true or false');
      return { deviceId: data.deviceId, sessionsEnded: data.sessionsEnded, currentSessionEnded: data.currentSessionEnded };
    },
  }),
  Object.freeze({
    name: 'deleteWatchlist',
    method: 'DELETE',
    pattern: new RegExp(`^/watchlists/${ID}$`),
    ids: (match) => ({ watchlistId: pathId(match[1]) }),
    validBody: NO_BODY,
    statuses: [204],
    parse: (answer) => {
      if (answer.data !== null && answer.data !== undefined) wrong('a 204 must have no body');
      return { deleted: true };
    },
  }),
  Object.freeze({
    name: 'renameDevice',
    method: 'PATCH',
    pattern: new RegExp(`^/me/devices/${ID}$`),
    ids: (match) => ({ deviceId: pathId(match[1]) }),
    validBody: (body) => hasOnly(body, ['label']) && isText(body.label, 60),
    statuses: [200],
    parse: (answer, { ids }) => {
      const [device] = normalizeDevices({ data: [answer.data] });
      if (device.deviceId !== ids.deviceId) wrong('the answer is about another device');
      return device; // the server may have cleaned the name, so it is not compared
    },
  }),
  Object.freeze({
    name: 'changeNotifications',
    method: 'PUT',
    pattern: /^\/me\/notification-preferences$/,
    ids: () => ({}),
    validBody: (body) => hasOnly(body, ['preferences']) && Array.isArray(body.preferences) && body.preferences.length > 0 && body.preferences.every(isSwitch),
    statuses: [200],
    parse: (answer, { body }) => {
      const rows = normalizeNotificationPreferences(answer.data);
      const saved = (change) => rows.some((row) => row.category === change.category && row.channel === change.channel && row.enabled === change.enabled);
      if (!body.preferences.every(saved)) wrong('the answer does not show the switches that were sent');
      return rows;
    },
  }),
  Object.freeze({
    name: 'decideConsent',
    method: 'POST',
    pattern: /^\/me\/consents$/,
    ids: () => ({}),
    validBody: (body) => hasOnly(body, ['purposeCode', 'version', 'action']) && CONSENT_PURPOSES.includes(body.purposeCode) && body.purposeCode !== 'TERMS_ACCEPTANCE' && isValidId(body.version) && ['GRANT', 'REVOKE'].includes(body.action),
    statuses: [200, 201],
    parse: (answer, { body }) => {
      const [consent] = normalizeConsents({ data: [answer.data] });
      if (consent.purposeCode !== body.purposeCode) wrong('the answer is about another policy');
      if (consent.lastDecision?.action !== body.action || consent.lastDecision.version !== body.version) wrong('the answer does not show the decision that was sent');
      return consent;
    },
  }),
  Object.freeze({
    name: 'savePreferences',
    method: 'PUT',
    pattern: /^\/me\/preferences$/,
    ids: () => ({}),
    validBody: (body) => isObject(body) && Object.keys(body).length > 0 && Object.keys(body).every((key) => Object.hasOwn(PREFERENCES, key) && PREFERENCES[key](body[key])),
    statuses: [200],
    parse: (answer, { body }) => {
      const saved = normalizePreferences(answer.data);
      if (Object.keys(body).some((key) => saved[key] !== body[key])) wrong('the answer does not show the preferences that were sent');
      return saved;
    },
  }),
  Object.freeze({
    name: 'requestStatement',
    method: 'POST',
    pattern: new RegExp(`^/accounts/${ID}/statements$`),
    ids: (match) => ({ accountId: pathId(match[1]) }),
    validBody: (body) => hasOnly(body, ['month', 'paperRunId']) && /^2\d{3}-(0[1-9]|1[0-2])$/.test(body.month) && isValidId(body.paperRunId),
    statuses: [200, 202],
    parse: (answer, { ids, body }) => {
      const document = normalizeDocument(answer.data, ids.accountId);
      if (document.period?.month !== body.month || document.paperRunId !== body.paperRunId) wrong('the answer is about another statement');
      return { documentId: document.documentId, alreadyThere: answer.status === 200 };
    },
  }),
  Object.freeze({
    name: 'changePassword',
    method: 'POST',
    pattern: /^\/auth\/password$/,
    ids: () => ({}),
    validBody: (body) => hasOnly(body, ['currentPassword', 'newPassword']) && typeof body.currentPassword === 'string' && body.currentPassword !== '' && body.currentPassword.length <= PASSWORD_MAX_CHARACTERS
      && passwordProblem(body.newPassword) === null && body.newPassword !== body.currentPassword,
    statuses: [204],
    parse: (answer) => {
      if (answer.data !== null && answer.data !== undefined) wrong('a 204 must have no body');
      return { changed: true };
    },
  }),
]);

/**
 * The allowlisted operation of a call, or null. Strict: upper-case method, an absolute path with no query, no fragment, no dot segment, no encoded character,
 * ids as plain decimal numbers that are positive safe integers.
 * @returns {{ operation: object, ids: Record<string, number> } | null}
 */
export function matchWriteOperation(method, path) {
  if (typeof method !== 'string' || typeof path !== 'string') return null;
  for (const operation of WRITE_OPERATIONS) {
    if (operation.method !== method) continue;
    const match = operation.pattern.exec(path);
    if (!match) continue;
    const ids = operation.ids(match);
    if (Object.values(ids).some((id) => id === null)) return null;
    return { operation, ids };
  }
  return null;
}
