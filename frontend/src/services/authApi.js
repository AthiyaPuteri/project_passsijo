import { normalizeChallenge, normalizeProfile, normalizeRefreshResponse, normalizeTokenResponse } from '../utils/authContract.js';
import { AppError, ERROR_CODES } from './appError.js';

/**
 * Raw authentication API. The application coordinates cookie operations in its composition layer.
 * Domain service for authentication (FE guide §8.2): one function per endpoint of the contract
 * (backend/docs/openapi.yaml v0.11.0), on top of the HTTP client of Batch 4.
 *
 *   login       POST /auth/login          200 tokens, or 202 CODE_REQUIRED
 *   verifyCode  POST /auth/login/verify   200 tokens
 *   refresh     POST /auth/refresh        200 tokens (the browser sends its HttpOnly cookie, no body)
 *   logout      POST /auth/logout         204
 *   me          GET  /me                  Profile
 *
 * What this module does: build the request, call the client, check the shape of the answer, and return small checked
 * objects (utils/authContract.js). A failure is thrown as the client's AppError; describeAuthError() (authErrors.js)
 * turns it into text for a screen.
 *
 * Every call says what it is with the option `auth` ('none': public, 'bearer': authenticated). That option is read by the
 * authentication transport (authTransport.js, Batch 8c-1). The service of the running app is built in authServices.js (Batch 8c-4), which adds the Bearer token; a plain HTTP client ignores it, and
 * logout and me still accept `headers` from the caller (an explicit Authorization header is never replaced).
 *
 * What it does NOT do (later batches): refresh by itself, retry, run a bootstrap, or touch the auth store.
 *
 * A browser (WEB) client never sends a device key (the server keeps it in an HttpOnly cookie) and never keeps the
 * refresh token. The password and the code are only ever put in the request body: never in a URL or a log.
 */

const USERNAME_MAX = 200; // the contract allows longer input than a valid name so the server can answer 400/401 itself
const PASSWORD_MAX = 200;
const CHALLENGE_ID = /^[A-Za-z0-9_-]{43}$/;
const CODE = /^[0-9]{6}$/;

function invalid(message) {
  return new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
}

function unreadable(what, cause) {
  return new AppError(`The answer to ${what} could not be read.`, { code: ERROR_CODES.INVALID_RESPONSE, cause });
}

/**
 * @param {{ get: Function, post: Function }} client an HTTP client from createHttpClient()
 */
export function createAuthApi(client) {
  if (!client || typeof client.get !== 'function' || typeof client.post !== 'function') throw new TypeError('createAuthApi needs an HTTP client.');

  return {
    /**
     * @param {{ username: string, password: string, signal?: AbortSignal }} input
     * @returns {Promise<{ kind: 'signedIn', session: ReturnType<typeof normalizeTokenResponse> } | { kind: 'verificationRequired', challenge: ReturnType<typeof normalizeChallenge> }>}
     */
    async login({ username, password, signal } = {}) {
      if (typeof username !== 'string' || username.length === 0 || username.length > USERNAME_MAX) throw invalid('username is required.');
      if (typeof password !== 'string' || password.length === 0 || password.length > PASSWORD_MAX) throw invalid('password is required.');
      const { data, status } = await client.post('/auth/login', { username, password, clientType: 'WEB' }, { signal, auth: 'none' });
      try {
        if (status === 202) return { kind: 'verificationRequired', challenge: normalizeChallenge(data) };
        if (status === 200) return { kind: 'signedIn', session: normalizeTokenResponse(data) };
      } catch (cause) {
        throw unreadable('sign-in', cause);
      }
      throw unreadable('sign-in');
    },

    /** @param {{ challengeId: string, code: string, signal?: AbortSignal }} input */
    async verifyCode({ challengeId, code, signal } = {}) {
      if (typeof challengeId !== 'string' || !CHALLENGE_ID.test(challengeId)) throw invalid('challengeId is not valid.');
      if (typeof code !== 'string' || !CODE.test(code)) throw invalid('code must be 6 digits.');
      const { data } = await client.post('/auth/login/verify', { challengeId, code }, { signal, auth: 'none' });
      try {
        return normalizeTokenResponse(data);
      } catch (cause) {
        throw unreadable('verification', cause);
      }
    },

    /** Swap the refresh cookie for a new token pair. No body: the cookie is the credential. */
    async refresh({ signal } = {}) {
      const { data } = await client.post('/auth/refresh', undefined, { signal, auth: 'none' });
      try {
        return normalizeRefreshResponse(data);
      } catch (cause) {
        throw new AppError('The answer to refresh could not be read.', {
          code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true, cause,
        });
      }
    },

    /** Raw logout for internal use under a shared lock after ownership verification. */
    async logout({ headers, signal } = {}) {
      const { status } = await client.post('/auth/logout', undefined, { headers, signal, auth: 'bearer' });
      if (status !== 204) {
        throw new AppError('The logout response could not be confirmed.', { code: ERROR_CODES.INVALID_RESPONSE, status, outcomeUncertain: true });
      }
      return { ok: true };
    },

    /** The signed-in user with staff roles. Authenticated: the transport adds the Bearer token (or the caller gives it in `headers`). */
    async me({ headers, signal, timeoutMs } = {}) {
      const { data } = await client.get('/me', { headers, signal, timeoutMs, auth: 'bearer' });
      try {
        return normalizeProfile(data);
      } catch (cause) {
        throw unreadable('the profile', cause);
      }
    },
  };
}
