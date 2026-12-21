import { isValidId } from '../utils/identifiers.js';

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
 *
 * Not here on purpose: DELETE /watchlists/{id} (no screen), PATCH /me/devices/{id} (device rename is deferred), PUT preferences (K5, K6), POST statements (K7),
 * POST /me/consents, push registration, and every trading, run and funding call. The list is closed: a new operation is a new, reviewed line here and a test.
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
