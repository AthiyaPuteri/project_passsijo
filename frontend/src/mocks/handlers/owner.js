import { findMockUserById, isRegisteredUser, lookupAccessToken } from '../auth/index.js';

/**
 * Who a request belongs to, for the business handlers (Batch 18c, REG-07). The identity is the one of the MOCK SESSION: the Bearer token names a session, the session names the user. Nothing
 * a caller sends (an id in the path, a query, a header other than the token) says whose request it is, and there is no "new user" flag anywhere.
 *
 * Three kinds of caller:
 *   - a token the mock issued, of a user made by registering  -> an ISOLATED customer: owns nothing yet. Whatever the token's state (valid, expired, session ended), the answer is
 *     still "owns nothing", never the demo data: a stale token must not turn into somebody else's data.
 *   - a token the mock issued, of a fixture user               -> the demo dataset (the fixture users share it, as before 18c; ASUMSI A23/A40).
 *   - no token, or a token the mock never issued (the tests' `test-only-token`) -> the demo dataset, as before 18c: the business handlers refuse nobody for a missing token.
 */
export function bearerTokenOf(request) {
  const [scheme, token] = (request.headers.get('authorization') ?? '').split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

/** The user id named by a token the mock issued (even an expired one), or null. */
export function ownerOf(request) {
  const token = bearerTokenOf(request);
  if (token === null) return null;
  return lookupAccessToken(token).record?.userId ?? null;
}

/** True when the request is made by a customer who registered in this page's life: it owns none of the demo data. */
export function isIsolatedCaller(request) {
  const userId = ownerOf(request);
  return userId !== null && isRegisteredUser(findMockUserById(userId));
}
