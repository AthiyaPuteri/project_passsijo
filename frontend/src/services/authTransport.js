import { AppError, ERROR_CODES } from './appError.js';
import { normalizeError } from './errorNormalizer.js';

/**
 * The authentication transport (FE guide §4.3, §8.2, §9.3; Batches 8c-1 and 8c-4): a thin layer ON TOP of the HTTP client of
 * Batch 4 that puts `Authorization: Bearer <access token>` on the requests that need a signed-in user, and only on those, and
 * that renews an expired token for a GET and asks again once.
 *
 * What it does
 *   - Every call must say what it is, with the option `auth`:
 *       auth: 'bearer'   an authenticated request: the access token of the CURRENT session is added
 *       auth: 'none'     a public request: no Bearer token is ever added
 *     There is no default and no guessing from the URL: a call without a valid `auth` is INVALID_REQUEST and nothing is
 *     sent. (A forgotten marker is therefore a loud programming error, never a token sent to the wrong endpoint.)
 *   - The token comes from the authentication state through a callback (`getAuth`), read ONCE at the start of each attempt
 *     (token and generation together), so a request is never half old session and half new session. The transport keeps
 *     no copy of it between calls, reads no browser storage, writes nothing to `window` or the console, and never puts it in a
 *     URL or an error message.
 *   - An `Authorization` header the caller set itself is respected and never replaced.
 *   - Optional `generation` (authenticated calls only): the authentication generation the caller started under. When
 *     the current generation is another one, the request is NOT sent and fails with REQUEST_ABORTED.
 *
 * Automatic refresh and replay (Batch 8c-4), only when `refreshSession` was given (the app wires the single-flight, cross-tab
 * refresh of Batches 8c-2 and 8c-3; this module never imports it). ALL of these must hold, or the error is returned untouched:
 *   - `auth: 'bearer'`, method GET (the only read that is renewed: a HEAD answer has no body, so the code TOKEN_EXPIRED can not be read from it), and `replay` is not 'never';
 *   - the answer is 401 with the backend code TOKEN_EXPIRED (no other 401, no 403, no 5xx, no network failure, no timeout,
 *     no abort) and the outcome is not uncertain;
 *   - the caller did not set an `Authorization` header (that header is theirs: it can not be renewed here);
 *   - the authentication generation is still the one the request started under.
 * Then: if the token in the state is already another one (a refresh finished while this request was on the wire) no refresh
 * is asked; otherwise `refreshSession({ signal })` is asked once. A refresh that fails fails the call with THAT error (the same
 * object, never turned into TOKEN_EXPIRED). After a good refresh the request is sent ONE more time, through the same client,
 * with the token now in the state and the generation it started under. Its answer, error included, is returned as it is: a
 * second TOKEN_EXPIRED starts nothing.
 * POST, PUT, PATCH and DELETE are never refreshed or replayed, whatever headers they carry (an Idempotency-Key is never created,
 * changed or removed here): FE guide §9.3, §12.
 *
 * What it does NOT do: single-flight or locks (the injected refresh does), clear or change the authentication state, choose the session failure policy, or retry for any other reason. The HTTP client does everything else,
 * unchanged: URL checks, timeout (per attempt), AbortSignal, body parsing and error normalization.
 *
 * The authentication state and the refresh are given as callbacks, not imported, so the store, the coordinator and the HTTP
 * client never import each other (FE guide §4.3). The wiring for the running app is in authServices.js.
 */

export const AUTH_MODES = Object.freeze(['bearer', 'none']);
export const REPLAY_MODES = Object.freeze(['safe', 'never']);
// GET only. A HEAD response has no body, so the backend code (TOKEN_EXPIRED) can not be read from it; nothing is assumed about it.
const REFRESHABLE_METHODS = new Set(['GET']);
const COOKIE_OPERATION_PATH = /(?:^|\/)auth\/(?:login(?:\/verify)?|refresh|logout)\/?$/i;

// A token is printable ASCII without spaces (the backend's JWTs are base64url text). Anything else is not attached.
const TOKEN_TEXT = /^[\x21-\x7e]+$/;

function invalid(message) {
  return new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
}

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** The failure of a request that was stopped because its authentication context is gone: like one aborted before it left. */
function contextChanged(method) {
  return normalizeError(new DOMException('The authentication context changed.', 'AbortError'), { method, transport: true, sent: false });
}

/**
 * @typedef {object} AuthSnapshot
 * @property {string} status one of the authentication statuses (useAuthStore)
 * @property {string | null} accessToken
 * @property {number} generation
 */

/**
 * @param {object} options
 * @param {{ get: Function, post: Function, put: Function, patch: Function, delete: Function, request: Function }} options.client
 *   an HTTP client from createHttpClient()
 * @param {() => AuthSnapshot} options.getAuth reads the authentication state NOW
 * @param {(options?: { signal?: AbortSignal }) => Promise<unknown>} [options.refreshSession] renews the access token (single-flight and
 *   cross-tab, injected). Without it nothing is ever refreshed or replayed.
 * @param {(error: unknown, context: object) => void} [options.onSessionFailure] observes app-token request failures
 * @param {boolean} [options.blockCookieOperations] reserves auth POSTs for coordinated core calls
 */
export function createAuthTransport({ client, getAuth, refreshSession, onSessionFailure, blockCookieOperations = false } = {}) {
  if (!client || ['request', 'get', 'post', 'put', 'patch', 'delete'].some((name) => typeof client[name] !== 'function')) {
    throw new TypeError('createAuthTransport needs an HTTP client.');
  }
  if (typeof getAuth !== 'function') throw new TypeError('createAuthTransport needs a getAuth function.');
  if (refreshSession !== undefined && typeof refreshSession !== 'function') throw new TypeError('refreshSession must be a function.');

  if (onSessionFailure !== undefined && typeof onSessionFailure !== 'function') throw new TypeError('onSessionFailure must be a function.');

  /** The caller's headers as a plain object copy, or null when they are not something the client accepts (it will say so). */
  function copyHeaders(headers) {
    if (headers === undefined) return {};
    if (typeof Headers !== 'undefined' && headers instanceof Headers) return Object.fromEntries(headers.entries());
    if (isPlainObject(headers)) return { ...headers };
    return null;
  }

  /**
   * Check the transport options and build the options for the HTTP client. Throws an AppError and sends nothing when the call is
   * not valid or its context is old.
   * @returns {{ clientOptions: object, bearer: boolean, generation: number | null, token: string | null, callerSetAuthorization: boolean, replay: string }}
   *   `token` is the token this attempt carries: a local value that lives only as long as the call.
   */
  function adapt(method, options) {
    if (!isPlainObject(options)) throw invalid('options must be an object with auth: "bearer" or auth: "none".');
    const { auth, generation, replay, ...forClient } = options;
    if (!AUTH_MODES.includes(auth)) throw invalid('auth must be "bearer" (authenticated request) or "none" (public request).');
    if (generation !== undefined && (!Number.isInteger(generation) || generation < 0)) throw invalid('generation must be a whole number.');
    if (replay !== undefined && !REPLAY_MODES.includes(replay)) throw invalid('replay must be "safe" or "never".');

    if (auth === 'none') {
      if (generation !== undefined) throw invalid('generation only applies to authenticated requests.');
      if (replay !== undefined) throw invalid('replay only applies to authenticated requests.');
      return { clientOptions: forClient, bearer: false, generation: null, token: null, callerSetAuthorization: false, replay: 'never' }; // no Bearer
    }

    const snapshot = getAuth(); // one read: token and generation belong together
    if (generation !== undefined && snapshot.generation !== generation) throw contextChanged(method);

    const headers = copyHeaders(forClient.headers);
    if (headers === null) {
      // let the HTTP client reject the wrong type, with its own message
      return { clientOptions: forClient, bearer: true, generation: snapshot.generation, token: null, callerSetAuthorization: false, replay: replay ?? 'safe' };
    }
    const callerSetAuthorization = Object.keys(headers).some((name) => name.toLowerCase() === 'authorization');
    const candidate = snapshot.status === 'authenticated' ? snapshot.accessToken : null;
    const token = !callerSetAuthorization && typeof candidate === 'string' && TOKEN_TEXT.test(candidate) ? candidate : null;
    if (token !== null) headers.Authorization = `Bearer ${token}`;
    return { clientOptions: { ...forClient, headers }, bearer: true, generation: snapshot.generation, token, callerSetAuthorization, replay: replay ?? 'safe' };
  }

  /** Whether a failed attempt may be renewed and sent once more (every condition of the policy above). */
  function mayRecover(method, attempt, error) {
    return (
      refreshSession !== undefined &&
      attempt.bearer &&
      attempt.replay !== 'never' &&
      REFRESHABLE_METHODS.has(method) &&
      !attempt.callerSetAuthorization &&
      attempt.token !== null && // this attempt really carried a token of the session
      error instanceof AppError &&
      error.status === 401 &&
      error.code === 'TOKEN_EXPIRED' &&
      error.outcomeUncertain !== true
    );
  }

  function reportFailure(error, method, attempt, replayed, signal) {
    if (!onSessionFailure || attempt.token === null || signal?.aborted) return;
    const current = getAuth();
    if (current.generation !== attempt.generation || current.accessToken !== attempt.token) return;
    onSessionFailure(error, {
      operation: 'request',
      method,
      generation: attempt.generation,
      usesSessionToken: true,
      callerSetAuthorization: attempt.callerSetAuthorization,
      afterRefresh: replayed,
      replayed,
    });
  }

  /**
   * @param {string} method upper case
   * @param {object} options the options of the call (transport options included)
   * @param {(clientOptions: object) => Promise<any>} call sends one attempt through the HTTP client
   */
  async function run(method, path, options, call) {
    if (blockCookieOperations && method === 'POST' && typeof path === 'string' &&
        COOKIE_OPERATION_PATH.test(path.replace(/\/\.(?=\/|$)/g, ''))) {
      throw invalid('Use the coordinated authentication service for this operation.');
    }
    const attempt = adapt(method, options);
    try {
      return await call(attempt.clientOptions);
    } catch (error) {
      if (mayRecover(method, attempt, error)) return recover(method, options, attempt, error, call);
      reportFailure(error, method, attempt, false, options.signal);
      throw error;
    }
  }

  async function recover(method, options, attempt, original, call) {
    const signal = options.signal;
    const stillTheSameSession = () => {
      const now = getAuth();
      return now.status === 'authenticated' && now.generation === attempt.generation ? now : null;
    };

    // The session of this request is gone (logout, another account): no refresh for anybody else's session, no replay.
    if (stillTheSameSession() === null || signal?.aborted) throw contextChanged(method);

    // A refresh that finished while this request was on the wire already renewed the token: no second refresh, just the replay.
    if (stillTheSameSession().accessToken === attempt.token) {
      await refreshSession({ signal }); // a failure leaves here as it is: the refresh's own error (REFRESH_TOKEN_*, SESSION_EXPIRED, REFRESH_LOCK_UNAVAILABLE, ...)
    }

    const renewed = stillTheSameSession();
    if (renewed === null || signal?.aborted) throw contextChanged(method);
    if (renewed.accessToken === attempt.token) throw original; // nothing new to send with: the token is still the expired one

    // ONE replay, through the same client: it can not start another refresh. The generation of the first attempt is enforced again.
    const replayAttempt = adapt(method, { ...options, generation: attempt.generation });
    try {
      return await call(replayAttempt.clientOptions);
    } catch (error) {
      reportFailure(error, method, replayAttempt, true, signal);
      throw error;
    }
  }

  // Every method is async: a wrong call is a rejected promise with an AppError, like the HTTP client's own errors.
  return Object.freeze({
    /** @param {string} method @param {string} path @param {import('./httpClient.js').RequestOptions & { auth: 'bearer' | 'none', generation?: number, replay?: 'safe' | 'never' }} options */
    request: async (method, path, options) => {
      const verb = String(method).toUpperCase();
      return run(verb, path, options, (clientOptions) => client.request(method, path, clientOptions));
    },
    get: async (path, options) => run('GET', path, options, (clientOptions) => client.get(path, clientOptions)),
    post: async (path, body, options) => run('POST', path, options, (clientOptions) => client.post(path, body, clientOptions)),
    put: async (path, body, options) => run('PUT', path, options, (clientOptions) => client.put(path, body, clientOptions)),
    patch: async (path, body, options) => run('PATCH', path, options, (clientOptions) => client.patch(path, body, clientOptions)),
    delete: async (path, options) => run('DELETE', path, options, (clientOptions) => client.delete(path, clientOptions)),
  });
}
