import { isSessionUsable, lookupAccessToken } from '../auth/index.js';
import { errorResponse } from '../http.js';

/**
 * The Bearer check of the backend's `authenticate` middleware (backend/src/middleware/authenticate.js, tokens.js and
 * authService.resolveSession, read only), in the backend's order:
 *
 *   no header, a scheme other than Bearer, or an empty token   401 AUTH_REQUIRED
 *   a token that was never issued                              401 TOKEN_INVALID
 *   a token whose time has passed                              401 TOKEN_EXPIRED   (the session is NOT ended: refresh may help)
 *   a good token whose session is revoked or over, or whose user is no longer ACTIVE   401 SESSION_ENDED
 *
 * The decisions come from the mock authentication state (src/mocks/auth); nothing is stored here. The mock tokens are
 * simulation texts: this does NOT prove the backend's real JWT (HS256, issuer, audience) validation.
 *
 * Used by the endpoints that need a signed-in user: logout and GET /me. It is NOT applied to the business handlers.
 *
 * @param {Request} request
 * @returns {{ response: Response } | { sessionId: number, userId: number }}
 */
export function authenticateBearer(request) {
  const [scheme, token] = (request.headers.get('authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) return { response: errorResponse({ status: 401, code: 'AUTH_REQUIRED', message: 'Please sign in.' }) };

  const found = lookupAccessToken(token);
  if (found.status === 'UNKNOWN') return { response: errorResponse({ status: 401, code: 'TOKEN_INVALID', message: 'Please sign in again.' }) };
  if (found.status === 'EXPIRED') {
    return { response: errorResponse({ status: 401, code: 'TOKEN_EXPIRED', message: 'Your sign-in has expired. Please refresh or sign in again.' }) };
  }

  const { sessionId, userId } = found.record;
  if (!isSessionUsable(sessionId)) {
    return { response: errorResponse({ status: 401, code: 'SESSION_ENDED', message: 'Your session has ended. Please sign in again.' }) };
  }
  return { sessionId, userId };
}
