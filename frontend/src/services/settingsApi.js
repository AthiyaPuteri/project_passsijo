import { AppError, ERROR_CODES } from './appError.js';
import { normalizeProfile } from '../utils/authContract.js';
import { normalizeConsents, normalizeNotificationPreferences, normalizePreferences } from '../utils/settingsContract.js';

/**
 * The READ service of the Settings screens (Batch 17d), on the read transport: it can not write: the changes are operations of services/accountWritePolicy.js, and PUT /me/profile belongs to the Community (K3).
 *   getAccount                    GET /me                           the account (User + staffRoles): username, e-mail, status. NOT the Community profile (that is GET /me/profile, services/profileApi.js)
 *   listNotificationPreferences   GET /me/notification-preferences  one row per offered category and channel
 *   listConsents                  GET /me/consents                  the current policies and my standing
 *   getPreferences                GET /me/preferences               theme, language, hidden balances and compact layout (app/usePreferenceSync.js)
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
    getPreferences: (options) => read('/me/preferences', normalizePreferences, options),
  });
}
