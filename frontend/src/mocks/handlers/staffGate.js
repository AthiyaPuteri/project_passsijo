import { authClock, findMockUserById, getSession, staffGrantsOf } from '../auth/index.js';
import { activeStaffRoleCodes } from '../../utils/authContract.js';
import { errorResponse } from '../http.js';
import { authenticateBearer } from './bearer.js';

/**
 * The gate of EVERY staff route of the mock (Batch 21b), in the order of the backend (backend/src/middleware/authenticate.js, then requireStaffRole.js, read only):
 *
 *   no Bearer token, a token the mock never issued, an expired one, a session that ended   401 AUTH_REQUIRED / TOKEN_INVALID / TOKEN_EXPIRED / SESSION_ENDED   (handlers/bearer.js)
 *   a caller who is not on the STAFF surface (a customer)                                  403 STAFF_ONLY
 *   a staff session that did not finish the e-mailed code step                              403 MFA_REQUIRED
 *   a staff member with no ACTIVE grant among the ones the route accepts                    403 ROLE_REQUIRED
 *
 * The grants are read NOW, on every request (the backend does the same, so a revoked grant stops working at once); a grant whose `expiresAt` has passed on the clock of the mock is not active. There is NO fallback to a demo user, no sentinel
 * token and no bypass of the code step. The validation of the query or the id of a route comes AFTER this gate (as in the backend: `authenticate`, `requireStaffRole`, `validate`).
 *
 * @param {Request} request
 * @param {string[]} grants the grants the route accepts (the backend's names)
 * @returns {{ response: Response } | { userId: number, sessionId: number, active: string[] }}
 */
export function authenticateStaff(request, grants) {
  const auth = authenticateBearer(request);
  if (auth.response) return auth;
  const user = findMockUserById(auth.userId);
  if (user?.role !== 'STAFF') return { response: errorResponse({ status: 403, code: 'STAFF_ONLY', message: 'This action is for staff only.' }) };
  if (getSession(auth.sessionId)?.mfaVerified !== true) {
    return { response: errorResponse({ status: 403, code: 'MFA_REQUIRED', message: 'Finish the verification step before using staff tools.' }) };
  }
  const active = activeStaffRoleCodes({ staffRoles: staffGrantsOf(user) }, authClock.now());
  if (!active.some((code) => grants.includes(code))) {
    return { response: errorResponse({ status: 403, code: 'ROLE_REQUIRED', message: `This action needs one of these roles: ${grants.join(', ')}.` }) };
  }
  return { userId: auth.userId, sessionId: auth.sessionId, active };
}
