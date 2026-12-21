import { STAFF_FIXTURES } from '../mocks/auth/staffUsers.js';

/**
 * The staff of the MOCK as the profile of a session (the shape of GET /me), for tests that render the staff area: the same id, user name, role and grants as mocks/auth/staffUsers.js, so `renderApp` gives each one a token the
 * auth mock really issued (a made-up token would be 401 on every staff read). `sinta_ops` (SUPPORT) is a fixture of the older list and is in test/authFixtures.js as STAFF with another id; use STAFF_USERS.sinta_ops for the mock one.
 */
const profileOf = (user) => Object.freeze({ userId: user.userId, username: user.username, role: user.role, status: user.status, email: user.email, emailVerified: user.emailVerified, staffRoles: user.staffRoles.map((role) => ({ ...role })) });

export const STAFF_USERS = Object.freeze({
  ...Object.fromEntries(STAFF_FIXTURES.map((user) => [user.username, profileOf(user)])),
  sinta_ops: Object.freeze({ userId: 3, username: 'sinta_ops', role: 'STAFF', status: 'ACTIVE', email: 'sinta.ops@example.test', emailVerified: true, staffRoles: [{ code: 'SUPPORT', expiresAt: null }] }),
});

/** All seven grants: every menu item and page. */
export const STAFF_ALL = STAFF_USERS.staf_semua_peran;
