import { AppError, ERROR_CODES } from './appError.js';
import { normalizeProfile } from '../utils/authContract.js';
import { normalizeConsents, normalizeNotificationPreferences } from '../utils/settingsContract.js';

/**
 * The READ service of the Settings screens (Batch 17d), on the read transport: it can not write. There is no PUT of the preferences, no POST of a consent and no PUT /me/profile here (K3, K5, K6).
 *   getAccount                    GET /me                           the account (User + staffRoles): username, e-mail, status. NOT the Community profile (that is GET /me/profile, services/profileApi.js)
 *   listNotificationPreferences   GET /me/notification-preferences  one row per offered category and channel
 *   listConsents                  GET /me/consents                  the current policies and my standing
 * An answer that is not what the contract promises is INVALID_RESPONSE. Nothing is kept.
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport the read transport (services/readTransport.js)
 */
export function createSettingsApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createSettingsApi needs a read transport.');
  const read = async (path, normalize, { signal } = {}) => {
    const { data } = await transport.get(path, { signal });
    try {
      return normalize(data);
    } catch (cause) {
      throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
    }
  };
  return Object.freeze({
    getAccount: (options) => read('/me', normalizeProfile, options),
    listNotificationPreferences: (options) => read('/me/notification-preferences', normalizeNotificationPreferences, options),
    listConsents: (options) => read('/me/consents', normalizeConsents, options),
  });
}
