import { AppError, ERROR_CODES } from './appError.js';
import { matchRegistrationOperation } from './registrationWritePolicy.js';

/**
 * The PUBLIC write transport of the registration (Batch 18b, decision D-07). It is separate from the authenticated transports on purpose: it
 * does not extend the non-trading write transport (17a), the order transport or the community transport, and it never touches the session.
 *
 *   - ALLOWLIST: only the method + path pair of registrationWritePolicy.js (POST /auth/register). Any other method, path, query, header or
 *     option is INVALID_REQUEST and nothing is sent.
 *   - PUBLIC: no Bearer token, no Authorization header, no Idempotency-Key, no header from the caller at all, and no cookies (`credentials: 'omit'`):
 *     the answer of a registration carries no token and sets no cookie.
 *   - BODY: exactly { username, email, password } and each valid (the same checks as the form, utils/registerContract.js).
 *   - NEVER SENT AGAIN: no retry, no replay, no loop. A timeout, a lost connection or a gateway error stays what the HTTP client made of it (an
 *     AppError with `outcomeUncertain: true` when the server may have created the account); since 18c ANY 5xx is marked uncertain here too (REG-08). The caller decides, and it never sends again by itself.
 *   - The answer is checked against what was asked (status 201, a CUSTOMER User with the same username and address). An answer that is not
 *     is INVALID_RESPONSE with `outcomeUncertain: true`: the account may exist.
 *   - ONE AT A TIME: while a registration is on the wire, the same one (same fields) shares that request, and a different one is refused. A
 *     double click or a second tab of code can not send two.
 *
 * It keeps nothing between calls (the password is only in the call), reads no storage, starts no timer, imports no store and no auth module.
 *
 * @param {object} options
 * @param {{ post: Function }} options.client an HTTP client (createHttpClient)
 */
export function createRegistrationTransport({ client } = {}) {
  if (!client || typeof client.post !== 'function') throw new TypeError('createRegistrationTransport needs an HTTP client.');

  let running = null; // { body, promise } while one request is on the wire
  const invalid = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
  const sameBody = (a, b) => a.username === b.username && a.email === b.email && a.password === b.password;

  async function send(operation, body, signal) {
    const options = { auth: 'none', credentials: 'omit' };
    if (signal !== undefined) options.signal = signal;
    let answer;
    try {
      answer = await client.post(operation.path, body, options);
    } catch (error) {
      // Batch 18c (REG-08): the contract documents only 400, 409 and 429 for a registration. ANY 5xx is an answer the contract does not promise: the server may have created the account before it failed
      // (the backend commits the user, then reads it back). So a 5xx is never read as "not created": it is an outcome of uncertain meaning, like a timeout. 400, 409 and 429 stay definite.
      if (error instanceof AppError && error.status !== null && error.status >= 500) error.outcomeUncertain = true;
      throw error;
    }
    const unreadable = (message, cause) => new AppError(message, { status: answer?.status ?? null, code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true, cause });
    if (!answer || !operation.statuses.includes(answer.status)) throw unreadable('The server answered a success that a registration does not expect.');
    let data;
    try {
      data = operation.parse(answer, { body });
    } catch (cause) {
      throw unreadable('The answer could not be read.', cause);
    }
    return { operation: operation.name, status: answer.status, data, requestId: answer.requestId ?? null };
  }

  return Object.freeze({
    /**
     * @param {'POST'} method
     * @param {string} path a path of the allowlist, without the API base
     * @param {object} input
     * @param {{ username: string, email: string, password: string }} input.body
     * @param {AbortSignal} [input.signal]
     * @returns {Promise<{ operation: string, status: number, data: object, requestId: string | null }>}
     */
    async request(method, path, input) {
      if (typeof input !== 'object' || input === null || Array.isArray(input)) throw invalid('The registration needs an options object with the body.');
      const { body, signal, ...rest } = input;
      if (Object.keys(rest).length > 0) throw invalid('A registration accepts only body and signal: nothing else.');
      if (signal !== undefined && !(signal instanceof AbortSignal)) throw invalid('signal must be an AbortSignal.');
      const operation = matchRegistrationOperation(method, path);
      if (operation === null) throw invalid('This method and path are not an allowed registration.');
      if (!operation.validBody(body)) throw invalid('The body is not what a registration takes.');

      if (running !== null) {
        if (sameBody(running.body, body)) return running.promise;
        throw invalid('Another registration is being sent. Wait for its answer.');
      }
      const entry = { body: { ...body }, promise: null };
      entry.promise = send(operation, entry.body, signal).finally(() => {
        running = null;
      });
      running = entry;
      return entry.promise;
    },
  });
}
