import { AppError, ERROR_CODES } from './appError.js';
import { normalizeDevices } from '../utils/deviceContract.js';

/**
 * The READ service of the devices (Batch 17a; OpenAPI `GET /api/v1/me/devices`), on the read transport: it can not write.
 * An answer that is not what the contract promises is INVALID_RESPONSE. Nothing is kept.
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport the read transport (services/readTransport.js)
 */
export function createDeviceApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createDeviceApi needs a read transport.');
  return Object.freeze({
    /** @returns {Promise<ReturnType<typeof normalizeDevices>>} */
    async listDevices({ signal } = {}) {
      const { data } = await transport.get('/me/devices', { signal });
      try {
        return normalizeDevices(data);
      } catch (cause) {
        throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
      }
    },
  });
}
