import { http } from 'msw';
import { getMockUser, toProfileResponse } from '../auth/index.js';
import { apiPath, jsonResponse } from '../http.js';
import { withScenario } from '../scenarios.js';
import { authenticateBearer } from './bearer.js';

/**
 * GET /api/v1/me: the signed-in user (schema Profile = User + staffRoles). Since Batch 8b-4 it needs a Bearer token and
 * answers from the MOCK SESSION: the token names a session, the session names the user (never a name sent by the caller).
 * The checks and error codes are those of handlers/bearer.js. Only /me and logout check a token; no other handler does.
 *
 * Scenarios: /me belongs to the "auth" domain (the sign-in family). It moved there from the "user" domain of Batch 5,
 * which no handler uses any more (a scenario limited to ["user"] now changes nothing). As for every handler, a scenario
 * answer REPLACES the real one: the token is not looked at.
 * The answer never carries a token, a password or a code.
 */
export const userHandlers = [
  http.get(
    apiPath('/me'),
    withScenario('auth', ({ request }) => {
      const caller = authenticateBearer(request);
      if (caller.response) return caller.response;
      return jsonResponse(toProfileResponse(getMockUser(caller.userId)));
    }),
  ),
];
