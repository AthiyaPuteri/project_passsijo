/**
 * Authentication fixtures for tests. Users have the shape of the contract (schema Profile in backend/docs/openapi.yaml):
 * exactly one `role` (CUSTOMER, STAFF or SYSTEM), and `staffRoles` as objects { code, expiresAt }.
 * Plain data, fictional: they are passed to the auth store the way a real sign-in will do it later. Tests only.
 */

const base = { status: 'ACTIVE', emailVerified: true };

export const CUSTOMER = Object.freeze({ ...base, userId: 1, username: 'raka_demo', role: 'CUSTOMER', email: 'raka.demo@example.test', staffRoles: [] });
export const STAFF = Object.freeze({ ...base, userId: 2, username: 'sinta_ops', role: 'STAFF', email: 'sinta.ops@example.test', staffRoles: [{ code: 'SUPPORT', expiresAt: null }] });
/** A staff user whose only role ended in the past: not active. */
export const STAFF_EXPIRED_ROLE = Object.freeze({ ...STAFF, userId: 3, username: 'staf_lama', staffRoles: [{ code: 'SUPPORT', expiresAt: '2020-01-01T00:00:00Z' }] });
export const SYSTEM_USER = Object.freeze({ ...base, userId: 4, username: 'sistem_internal', role: 'SYSTEM', email: null, staffRoles: [] });

export const ACCESS_EXPIRES_AT = '2026-12-14T08:15:00Z';
export const SESSION_EXPIRES_AT = '2026-12-21T08:00:00Z';

/** The input of useAuthStore.setSession for a user. The token is a made-up text, never a real credential. */
export const sessionOf = (user, overrides = {}) => ({
  user,
  accessToken: 'test-only-token',
  accessTokenExpiresAt: ACCESS_EXPIRES_AT,
  sessionExpiresAt: SESSION_EXPIRES_AT,
  ...overrides,
});
