import { AppError, ERROR_CODES } from './appError.js';
import { matchSupportOperation } from './supportWritePolicy.js';

/**
 * The AUTHENTICATED write transport of the customer Support (Batch 19c, decision D-S8). It sits on an auth transport the CALLER gives it, like the onboarding write transport, but it is a separate module with its own closed
 * allowlist (supportWritePolicy.js): nothing of the other write policies is widened, and nothing allowed there is reachable here.
 *
 *   - ALLOWLIST: only POST /support/cases and POST /support/cases/{caseId}/messages, each with exactly the body of its policy. Any other method, path, query, header or option is INVALID_REQUEST and nothing is sent.
 *   - Bearer only (`auth: 'bearer'`) and NO header at all from the caller: not an Authorization, not an Idempotency-Key (the contract has none for Support and none is made up).
 *   - `replay: 'never'` and no loop of its own: a write is sent ONCE. A timeout, a lost connection or a 5xx stays what the HTTP client made of it (a 5xx is marked `outcomeUncertain` here); nothing is ever sent again by this file.
 *   - AUTH GENERATION: `generation` is required. The call is refused before it leaves when the session is not authenticated or is not the generation the caller started under (REQUEST_ABORTED, sent: false). When the answer
 *     (or the failure) arrives after the session changed, it is DISCARDED: REQUEST_ABORTED with `outcomeUncertain` when it was sent, never applied to the new session.
 *   - The answer is checked against what was asked (status 201, the case is the one that was asked about). An answer that is not is INVALID_RESPONSE with `outcomeUncertain: true`.
 *   - The same call (path, body, generation) while one is on the wire shares that one request: a double click or a second Enter sends one write.
 *
 * It keeps nothing between calls, reads no storage, starts no timer, logs nothing and imports no store: the auth state arrives as `getAuth`. It never puts a text it was given into an error.
 *
 * @param {object} options
 * @param {{ post: Function }} options.transport an auth transport (createAuthTransport)
 * @param {() => { status: string, generation: number }} options.getAuth reads the authentication state NOW
 */
export function createSupportWriteTransport({ transport, getAuth } = {}) {
  if (!transport || typeof transport.post !== 'function') throw new TypeError('createSupportWriteTransport needs an auth transport.');
  if (typeof getAuth !== 'function') throw new TypeError('createSupportWriteTransport needs a getAuth function.');

  const inFlight = new Map();
  const invalid = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
  const isCurrent = (generation) => {
    const now = getAuth();
    return now.status === 'authenticated' && now.generation === generation;
  };
  const discarded = (sent) => new AppError('The session changed while the request was on the wire.', { code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: sent });

  async function send(path, { body, generation, signal }, { operation, caseId }) {
    if (!isCurrent(generation)) throw discarded(false);
    const options = { auth: 'bearer', replay: 'never', generation };
    if (signal !== undefined) options.signal = signal;

    let answer;
    try {
      answer = await transport.post(path, body, options);
    } catch (error) {
      if (operation.uncertainOn5xx === true && error instanceof AppError && error.status !== null && error.status >= 500) error.outcomeUncertain = true;
      if (!isCurrent(generation)) throw discarded(!(error instanceof AppError) || error.outcomeUncertain || error.status !== null);
      throw error;
    }
    if (!isCurrent(generation)) throw discarded(true);

    const unreadable = (message, cause) => new AppError(message, { status: answer?.status ?? null, code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true, cause });
    if (!answer || !operation.statuses.includes(answer.status)) throw unreadable('The server answered a success that this request does not expect.');
    let data;
    try {
      data = operation.parse(answer, { body, caseId });
    } catch (cause) {
      throw unreadable('The answer could not be read.', cause);
    }
    return { operation: operation.name, status: answer.status, data, requestId: answer.requestId ?? null };
  }

  return Object.freeze({
    /** Whether `generation` is still the authenticated session of the app. */
    isCurrent,
    /**
     * @param {'POST'} method
     * @param {string} path a path of the allowlist, without the API base
     * @param {{ body: object, generation: number, signal?: AbortSignal }} input
     * @returns {Promise<{ operation: string, status: number, data: object, requestId: string | null }>}
     */
    async request(method, path, input) {
      if (typeof input !== 'object' || input === null || Array.isArray(input)) throw invalid('The write needs an options object with the generation.');
      const { body, generation, signal, ...rest } = input;
      if (Object.keys(rest).length > 0) throw invalid('A write accepts only body, generation and signal: nothing else (no header).');
      if (!Number.isInteger(generation) || generation < 0) throw invalid('The write needs the authentication generation it started under.');
      if (signal !== undefined && !(signal instanceof AbortSignal)) throw invalid('signal must be an AbortSignal.');
      const matched = matchSupportOperation(method, path);
      if (matched === null) throw invalid('This method and path are not an allowed Support write.');
      if (!matched.operation.validBody(body)) throw invalid('The body is not what this operation takes.');

      const key = `${generation} ${method} ${path} ${JSON.stringify(body)}`;
      const running = inFlight.get(key);
      if (running) return running;
      const promise = send(path, { body, generation, signal }, matched).finally(() => {
        inFlight.delete(key);
      });
      inFlight.set(key, promise);
      return promise;
    },
  });
}
