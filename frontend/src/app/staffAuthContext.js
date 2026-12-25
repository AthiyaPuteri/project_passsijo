import { readRedirectParam } from './routePolicy.js';

/**
 * Presentation only (UX-1B.2): is this sign-in page reached on the way to the Staff Console? True when the SAFE `?next=` target
 * (routePolicy.readRedirectParam, the same allowlist the guards use) is a /staff page. It is navigation intent, never the account
 * type: the username is not read, nothing is asked of the server, and it grants nothing. After the code, signedInDestination()
 * still sends each user to their own area. A customer who opens /login?next=/staff only sees the Staff look; the errors are the same.
 * @param {string | undefined} search the query string of /login or /verify-device
 * @returns {'staff' | 'default'}
 */
export function authContextFor(search) {
  const target = readRedirectParam(search, null);
  return target !== null && (target === '/staff' || target.startsWith('/staff/') || target.startsWith('/staff?')) ? 'staff' : 'default';
}
