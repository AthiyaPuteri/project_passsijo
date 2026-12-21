import { isIdempotencyKey } from '../utils/onboardingContract.js';
import { AppError, ERROR_CODES } from './appError.js';
import { matchOnboardingOperation } from './onboardingWritePolicy.js';

/**
 * The AUTHENTICATED write transport of the onboarding (Batch 18c, decision D-07). It sits on an auth transport the CALLER gives it, like the non-trading write transport of 17a, but it is a separate module with its own closed
 * allowlist (onboardingWritePolicy.js): nothing of 17a, the order transport or the community transport is widened, and nothing allowed there is reachable here.
 *
 *   - ALLOWLIST: only the three operations of onboardingWritePolicy.js (POST /me/consents, POST /risk-assessments, POST /applications), each with the body of its policy. Any other method, path, query, header or option is INVALID_REQUEST and nothing is sent.
 *   - Bearer only (`auth: 'bearer'`), never a header from the caller: no Authorization and nothing else. The ONE header this transport ever sets is the `Idempotency-Key` of POST /applications, from the `idempotencyKey` input
 *     (a UUID the caller made once per intent; this transport never makes, changes or removes one). An operation whose policy says `idempotency: 'none'` REFUSES a key; the application REQUIRES exactly one.
 *   - `replay: 'never'` and no loop of its own: a write is sent ONCE. A timeout, a lost connection or a 5xx stays what the HTTP client made of it; this transport never sends again. The caller decides, usually a READ.
 *   - AUTH GENERATION: `generation` is required. The call is refused before it leaves when the session is not authenticated or is not the generation the caller started under (REQUEST_ABORTED, sent: false). When the answer
 *     (or the failure) arrives after the session changed (logout, another account), it is DISCARDED: REQUEST_ABORTED with `outcomeUncertain: true`, never applied to the new session.
 *   - The answer is checked against what was asked (same policy, shows the decision sent, status 200 or 201). An answer that is not is INVALID_RESPONSE with `outcomeUncertain: true`.
 *   - The same call (method, path, body, generation) while one is on the wire shares that one request: a double click sends one write.
 *
 * It keeps nothing between calls, reads no storage, starts no timer and imports no store: the auth state arrives as `getAuth`.
 *
 * @param {object} options
 * @param {{ post: Function }} options.transport an auth transport (createAuthTransport)
 * @param {() => { status: string, generation: number }} options.getAuth reads the authentication state NOW
 */
export function createOnboardingWriteTransport({ transport, getAuth } = {}) {
  if (!transport || typeof transport.post !== 'function') throw new TypeError('createOnboardingWriteTransport needs an auth transport.');
  if (typeof getAuth !== 'function') throw new TypeError('createOnboardingWriteTransport needs a getAuth function.');

  const inFlight = new Map();
  const invalid = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
  const isCurrent = (generation) => {
    const now = getAuth();
    return now.status === 'authenticated' && now.generation === generation;
  };
  const discarded = (sent) => new AppError('The session changed while the request was on the wire.', { code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: sent });

  async function send(path, { body, generation, signal, idempotencyKey }, operation) {
    if (!isCurrent(generation)) throw discarded(false);
    const options = { auth: 'bearer', replay: 'never', generation };
    if (idempotencyKey !== undefined) options.headers = { 'Idempotency-Key': idempotencyKey };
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
      data = operation.parse(answer, { body });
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
     * @param {object} input
     * @param {object} input.body exactly the body of the operation
     * @param {string} [input.idempotencyKey] POST /applications only: the UUID of this intent (required there, refused elsewhere)
     * @param {number} input.generation the authentication generation the caller started under
     * @param {AbortSignal} [input.signal]
     * @returns {Promise<{ operation: string, status: number, data: object, requestId: string | null }>}
     */
    async request(method, path, input) {
      if (typeof input !== 'object' || input === null || Array.isArray(input)) throw invalid('The write needs an options object with the generation.');
      const { body, generation, signal, idempotencyKey, ...rest } = input;
      if (Object.keys(rest).length > 0) throw invalid('A write accepts only body, generation and signal: nothing else.');
      if (!Number.isInteger(generation) || generation < 0) throw invalid('The write needs the authentication generation it started under.');
      if (signal !== undefined && !(signal instanceof AbortSignal)) throw invalid('signal must be an AbortSignal.');
      const operation = matchOnboardingOperation(method, path);
      if (operation === null) throw invalid('This method and path are not an allowed onboarding write.');
      if (!operation.validBody(body)) throw invalid('The body is not what this operation takes.');
      if (operation.idempotency === 'required' && !isIdempotencyKey(idempotencyKey)) throw invalid('This operation needs exactly one Idempotency-Key, a UUID made once for this intent.');
      if (operation.idempotency === 'none' && idempotencyKey !== undefined) throw invalid('This operation takes no Idempotency-Key.');

      const key = `${generation} ${method} ${path} ${idempotencyKey ?? ''} ${JSON.stringify(body)}`;
      const running = inFlight.get(key);
      if (running) return running;
      const promise = send(path, { body, generation, signal, idempotencyKey }, operation).finally(() => {
        inFlight.delete(key);
      });
      inFlight.set(key, promise);
      return promise;
    },
  });
}
