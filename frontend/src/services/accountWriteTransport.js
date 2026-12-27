import { AppError, ERROR_CODES } from './appError.js';
import { matchWriteOperation } from './accountWritePolicy.js';

/**
 * The non-trading WRITE transport (Batch 17a, decision K2). It sits on an auth transport the CALLER gives it and adds the rules of a change that is not a trade:
 *
 *   - ALLOWLIST: only the method + path pairs of accountWritePolicy.js. Any other path, method, query, header or option is INVALID_REQUEST and nothing is sent.
 *   - Bearer only (`auth: 'bearer'`), never a header from the caller: no Authorization, no Idempotency-Key, nothing else. This transport never makes a key (the contract
 *     of these operations has none).
 *   - `replay: 'never'` and no loop of its own: a write is sent ONCE. A timeout, a lost connection or a 5xx stays what the HTTP client made of it (an AppError with
 *     `outcomeUncertain: true` when the server may have done it); this transport never sends again. The caller decides what to do, usually a READ.
 *   - AUTH GENERATION: `generation` is required. The call is refused before it leaves when the session is not authenticated or is not the generation the caller started
 *     under (REQUEST_ABORTED, sent: false). When the answer (or the failure) arrives after the session changed (logout, another account), it is DISCARDED:
 *     REQUEST_ABORTED with `outcomeUncertain: true`, never applied to the new session.
 *   - The answer is checked against what was asked (same id, same name, expected status). An answer that is not is INVALID_RESPONSE with `outcomeUncertain: true`.
 *   - The same call (method, path, body, generation) while one is on the wire shares that one request: a double click sends one write.
 *
 * It keeps nothing between calls, reads no storage, starts no timer and imports no store: the auth state arrives as `getAuth`.
 *
 * @param {object} options
 * @param {{ post: Function, put: Function, patch: Function, delete: Function }} options.transport an auth transport (createAuthTransport)
 * @param {() => { status: string, generation: number }} options.getAuth reads the authentication state NOW
 */
export function createAccountWriteTransport({ transport, getAuth } = {}) {
  if (!transport || ['post', 'put', 'patch', 'delete'].some((verb) => typeof transport[verb] !== 'function')) throw new TypeError('createAccountWriteTransport needs an auth transport.');
  if (typeof getAuth !== 'function') throw new TypeError('createAccountWriteTransport needs a getAuth function.');

  const inFlight = new Map();
  const invalid = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
  const isCurrent = (generation) => {
    const now = getAuth();
    return now.status === 'authenticated' && now.generation === generation;
  };
  const discarded = (sent) => new AppError('The session changed while the request was on the wire.', { code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: sent });

  async function send(method, path, { body, generation, signal }, matched) {
    if (!isCurrent(generation)) throw discarded(false);
    const { operation, ids } = matched;
    const options = { auth: 'bearer', replay: 'never', generation };
    if (signal !== undefined) options.signal = signal;

    let answer;
    try {
      answer = operation.method === 'DELETE' ? await transport.delete(path, options) : await transport[operation.method.toLowerCase()](path, body, options);
    } catch (error) {
      if (!isCurrent(generation)) throw discarded(!(error instanceof AppError) || error.outcomeUncertain || error.status !== null);
      throw error;
    }
    if (!isCurrent(generation)) throw discarded(true);

    const unreadable = (message, cause) => new AppError(message, { status: answer?.status ?? null, code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true, cause });
    if (!answer || !operation.statuses.includes(answer.status)) throw unreadable('The server answered a success that this request does not expect.');
    let data;
    try {
      data = operation.parse(answer, { ids, body });
    } catch (cause) {
      throw unreadable('The answer could not be read.', cause);
    }
    return { operation: operation.name, status: answer.status, data, requestId: answer.requestId ?? null };
  }

  return Object.freeze({
    /** Whether `generation` is still the authenticated session of the app. Used to decide whether a later answer may still be applied. */
    isCurrent,
    /**
     * @param {'POST' | 'PUT' | 'PATCH' | 'DELETE'} method
     * @param {string} path a path of the allowlist, without the API base
     * @param {object} input
     * @param {object} [input.body] exactly the body of the operation (none for most)
     * @param {number} input.generation the authentication generation the caller started under
     * @param {AbortSignal} [input.signal]
     * @returns {Promise<{ operation: string, status: number, data: object, requestId: string | null }>}
     */
    async request(method, path, input) {
      if (typeof input !== 'object' || input === null || Array.isArray(input)) throw invalid('The write needs an options object with the generation.');
      const { body, generation, signal, ...rest } = input;
      if (Object.keys(rest).length > 0) throw invalid('A write accepts only body, generation and signal: nothing else.');
      if (!Number.isInteger(generation) || generation < 0) throw invalid('The write needs the authentication generation it started under.');
      if (signal !== undefined && !(signal instanceof AbortSignal)) throw invalid('signal must be an AbortSignal.');
      const matched = matchWriteOperation(method, path);
      if (matched === null) throw invalid('This method and path are not an allowed non-trading write.');
      if (!matched.operation.validBody(body)) throw invalid('The body is not what this operation takes.');

      const key = `${generation} ${method} ${path} ${body === undefined ? '' : JSON.stringify(body)}`;
      const running = inFlight.get(key);
      if (running) return running;
      const promise = send(method, path, { body, generation, signal }, matched).finally(() => {
        inFlight.delete(key);
      });
      inFlight.set(key, promise);
      return promise;
    },
  });
}
