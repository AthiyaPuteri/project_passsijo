import { normalizeLegalText } from '../utils/legalContract.js';
import { AppError, ERROR_CODES } from './appError.js';

/**
 * The approved terms, privacy policy and consent texts (GET /legal). Public: people read them before they register, so no token is sent.
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport the app transport
 */
export function createLegalApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createLegalApi needs a transport with get.');
  return Object.freeze({
    /** @returns {Promise<ReturnType<typeof normalizeLegalText> | null>} null: an admin has not approved a text yet */
    async getLegalText({ signal } = {}) {
      let answer;
      try {
        answer = await transport.get('/legal', { signal, auth: 'none', credentials: 'omit' });
      } catch (error) {
        if (error?.code === 'LEGAL_TEXT_NOT_PUBLISHED') return null; // any other 404 is a wrong address or an older backend
        throw error;
      }
      try {
        return normalizeLegalText(answer.data);
      } catch (cause) {
        throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
      }
    },
  });
}
