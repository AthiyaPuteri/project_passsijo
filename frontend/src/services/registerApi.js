import { registrationProblems } from '../utils/registerContract.js';
import { AppError, ERROR_CODES } from './appError.js';

/**
 * Domain service of the registration (Batch 18b; OpenAPI `POST /auth/register`), on the registration transport (registrationWriteTransport.js):
 *
 *   register   POST /auth/register   { username, email, password }   201 User (no token)
 *
 * It checks the input once more (the transport checks it too), sends ONE request and returns the small checked user. It never signs anybody in,
 * reads or writes no auth state, keeps and logs no password, and never sends again: what to do with a failure is the caller's decision
 * (registerModel.js turns it into text; an answer of uncertain meaning is NOT a reason to send again).
 *
 * @param {{ request: (method: 'POST', path: string, input: object) => Promise<{ data: object }> }} transport a registration transport
 */
export function createRegisterApi(transport) {
  if (!transport || typeof transport.request !== 'function') throw new TypeError('createRegisterApi needs a registration transport.');

  return Object.freeze({
    /**
     * @param {{ username: string, email: string, password: string, signal?: AbortSignal }} input
     * @returns {Promise<{ user: { userId: number, username: string, email: string, status: string | null, emailVerified: boolean } }>}
     */
    async register({ username, email, password, signal } = {}) {
      if (Object.keys(registrationProblems({ username, email, password })).length > 0) {
        throw new AppError('The registration is not valid.', { code: ERROR_CODES.INVALID_REQUEST });
      }
      const input = { body: { username, email, password } };
      if (signal !== undefined) input.signal = signal;
      const answer = await transport.request('POST', '/auth/register', input);
      return { user: answer.data };
    },
  });
}
