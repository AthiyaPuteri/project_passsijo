import { AppError, ERROR_CODES } from './appError.js';
import { evaluateDeviceRevocation } from '../utils/deviceContract.js';

/** The name approved in Batch 17 (K8). It is used only when the user starts the first watchlist action. */
export const DEFAULT_WATCHLIST_NAME = 'Pantauan Utama';

/**
 * The non-trading write operations of Batch 17 as functions (Batch 17a; decisions K2, K4, K8), on the write transport (accountWriteTransport.js) and two READS
 * that are given to it. There is NO screen here: the pages of 17b-17d call these through hooks. Every function needs the `generation` the screen started under.
 *
 *   createDefaultWatchlist   POST /watchlists with the approved name, only when the user started it, with a READ-BACK when the outcome is not clear
 *   addWatchlistItem / removeWatchlistItem
 *   markNotificationRead / markAllNotificationsRead
 *   revokeDevice             only for a device that a FRESH list proves is not the current one (see utils/deviceContract.js)
 *   createWatchlist / deleteWatchlist, renameDevice, changeNotification, decideConsent, savePreferences, requestStatement, changePassword   one request each, as the allowlist describes it
 *
 * Nothing is sent twice by this file. Nothing here changes the authentication state.
 *
 * @param {object} options
 * @param {{ request: Function, isCurrent: (generation: number) => boolean }} options.writeTransport
 * @param {(options?: { signal?: AbortSignal }) => Promise<Array<{ watchlistId: number, name: string, items: object[] }>>} options.listWatchlists GET /watchlists (marketApi.listWatchlists)
 * @param {(options?: { signal?: AbortSignal }) => Promise<object[]>} options.listDevices GET /me/devices (deviceApi.listDevices)
 */
export function createAccountWriteApi({ writeTransport, listWatchlists, listDevices } = {}) {
  if (!writeTransport || typeof writeTransport.request !== 'function' || typeof writeTransport.isCurrent !== 'function') throw new TypeError('createAccountWriteApi needs the write transport.');
  if (typeof listWatchlists !== 'function' || typeof listDevices !== 'function') throw new TypeError('createAccountWriteApi needs listWatchlists and listDevices.');

  const refuse = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
  const base = ({ generation, signal }) => (signal === undefined ? { generation } : { generation, signal });
  const stale = () => new AppError('The session changed while the request was running.', { code: ERROR_CODES.REQUEST_ABORTED });

  /** The READ-BACK: the list with the name, or null. A read that fails, or that arrives for another session, leaves the outcome unknown. */
  async function findByName(name, input) {
    const lists = await listWatchlists(input.signal === undefined ? {} : { signal: input.signal });
    if (!writeTransport.isCurrent(input.generation)) throw stale();
    return lists.find((list) => list.name === name) ?? null;
  }

  return Object.freeze({
    /**
     * Creates the default list ONLY when `userInitiated` is true (the user pressed the first "add to watchlist"); a page that merely opened never calls this.
     * Result `outcome`:
     *   'created'                    this POST created it (the answer was a 201 about the list asked for)
     *   'already-present'            the user already had a list (read BEFORE the POST): no POST was sent
     *   'present-after-conflict'     the POST answered 409 and a read shows the list. A 409 alone is NOT success; the list is the user's, but whether THIS request made it is not claimed
     *   'present-after-uncertain'    the POST's outcome was uncertain (timeout, lost connection, 502/504, unreadable answer) and a read shows the list; `createdByThisRequest` is unknown
     * Anything else throws and the POST is NOT repeated: an error that is not uncertain (400, 401, 5xx) is rethrown as it is; when the outcome is uncertain or the 409 can not be explained by a read,
     * the ORIGINAL error is rethrown (outcomeUncertain stays true) and the caller must show "not sure" and re-read, never "failed" or "done".
     * @returns {Promise<{ outcome: string, watchlist: { watchlistId: number, name: string }, createdByThisRequest: boolean | null }>}
     */
    async createDefaultWatchlist({ userInitiated, generation, signal } = {}) {
      if (userInitiated !== true) throw refuse('The default watchlist is only made when the user starts the action.');
      const input = { generation, signal };
      const existing = await listWatchlists(signal === undefined ? {} : { signal });
      if (!writeTransport.isCurrent(generation)) throw stale();
      if (existing.length > 0) {
        const chosen = existing.find((list) => list.name === DEFAULT_WATCHLIST_NAME) ?? existing[0];
        return { outcome: 'already-present', watchlist: { watchlistId: chosen.watchlistId, name: chosen.name }, createdByThisRequest: false };
      }
      try {
        const answer = await writeTransport.request('POST', '/watchlists', { ...base(input), body: { name: DEFAULT_WATCHLIST_NAME } });
        return { outcome: 'created', watchlist: answer.data, createdByThisRequest: true };
      } catch (error) {
        const conflict = error instanceof AppError && error.status === 409;
        const uncertain = error instanceof AppError && error.outcomeUncertain === true;
        if (!conflict && !uncertain) throw error;
        let found;
        try {
          found = await findByName(DEFAULT_WATCHLIST_NAME, input);
        } catch {
          throw error; // the read-back failed or is for another session: keep the original, uncertain error
        }
        if (found === null) throw error;
        return {
          outcome: conflict ? 'present-after-conflict' : 'present-after-uncertain',
          watchlist: { watchlistId: found.watchlistId, name: found.name },
          createdByThisRequest: null,
        };
      }
    },

    createWatchlist: ({ name, ...rest }) => writeTransport.request('POST', '/watchlists', { ...base(rest), body: { name } }),
    deleteWatchlist: ({ watchlistId, ...rest }) => writeTransport.request('DELETE', `/watchlists/${watchlistId}`, base(rest)),
    renameDevice: ({ deviceId, label, ...rest }) => writeTransport.request('PATCH', `/me/devices/${deviceId}`, { ...base(rest), body: { label } }),
    changeNotification: ({ category, channel, enabled, ...rest }) => writeTransport.request('PUT', '/me/notification-preferences', { ...base(rest), body: { preferences: [{ category, channel, enabled }] } }),
    decideConsent: ({ purposeCode, version, action, ...rest }) => writeTransport.request('POST', '/me/consents', { ...base(rest), body: { purposeCode, version, action } }),
    savePreferences: ({ preferences, ...rest }) => writeTransport.request('PUT', '/me/preferences', { ...base(rest), body: preferences }),
    /** Asking again for the same run and month answers with the document that is there, so this needs no key and may be repeated by the user. */
    requestStatement: ({ accountId, paperRunId, month, ...rest }) => writeTransport.request('POST', `/accounts/${accountId}/statements`, { ...base(rest), body: { month, paperRunId } }),
    changePassword: ({ currentPassword, newPassword, ...rest }) => writeTransport.request('POST', '/auth/password', { ...base(rest), body: { currentPassword, newPassword } }),
    addWatchlistItem: ({ watchlistId, instrumentId, ...rest }) =>
      writeTransport.request('POST', `/watchlists/${watchlistId}/items`, { ...base(rest), body: { instrumentId } }),
    removeWatchlistItem: ({ watchlistId, instrumentId, ...rest }) => writeTransport.request('DELETE', `/watchlists/${watchlistId}/items/${instrumentId}`, base(rest)),
    markNotificationRead: ({ notificationId, ...rest }) => writeTransport.request('POST', `/notifications/${notificationId}/read`, base(rest)),
    markAllNotificationsRead: (rest) => writeTransport.request('POST', '/notifications/read-all', base(rest)),

    /**
     * Removes a device that is NOT this one. It reads the device list again right before: the revocation is refused (INVALID_REQUEST, nothing sent) unless exactly one device says
     * `current: true` and the target is another. An answer with `currentSessionEnded: true` can not be explained by that check, so it is an uncertain INVALID_RESPONSE (the session is
     * probably over: the next authenticated call will say so through the normal session handling; this file does not touch the authentication state).
     * @returns {Promise<{ deviceId: number, sessionsEnded: number }>}
     */
    async revokeDevice({ deviceId, generation, signal } = {}) {
      const input = { generation, signal };
      const devices = await listDevices(signal === undefined ? {} : { signal });
      if (!writeTransport.isCurrent(generation)) throw stale();
      const verdict = evaluateDeviceRevocation(devices, deviceId);
      if (!verdict.available) throw refuse(`This device can not be removed from here (${verdict.reason}).`);
      const answer = await writeTransport.request('POST', `/me/devices/${deviceId}/revoke`, base(input));
      if (answer.data.currentSessionEnded) {
        throw new AppError('The server ended this session, which the device check did not expect.', { status: answer.status, code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
      }
      return { deviceId: answer.data.deviceId, sessionsEnded: answer.data.sessionsEnded };
    },
  });
}
