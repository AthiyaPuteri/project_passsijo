import { deepFreeze } from '../data/freeze.js';

/**
 * The synthetic STAFF of the mock (Batch 21b), kept apart from MOCK_USERS so the older fixture list (and the tests that pin it) stays as it was. Every address uses the reserved ".test" domain and every person is made up.
 * They sign in like `sinta_ops`: the same sign-in phrase, and a code at EVERY sign-in (STAFF_SIGN_IN, the mock code of credentials.js). What each one is for (the grants are the backend's names, requireStaffRole):
 *
 *   moderator_dina       MODERATOR                         the moderation routes only (ADMIN would not reach them either)
 *   penerbit_hadi        RESEARCH_PUBLISHER                research publisher A
 *   penerbit_rina        RESEARCH_PUBLISHER                research publisher B (the second person of "four eyes")
 *   ops_trading_aji      TRADING_OPS                       ops status, three service controls, replay of dead events
 *   ops_ai_maya          AI_OPS                            reads the service controls, may switch AI only
 *   ops_keamanan_tio     SECURITY_OPS                      ops status and every service control, no replay
 *   admin_bayu           ADMIN                             ops and support; NOT moderation, NOT research
 *   staf_multi_sari      SUPPORT + MODERATOR               two independent grants
 *   staf_lain            FUTURE_ROLE (a code no route accepts) opens the landing page and nothing else
 *   kepatuhan_wira       COMPLIANCE                        the audit log only
 *   staf_semua_peran     all eight grants                  for the tests of the menu and of the pages that every grant opens
 *
 * Their ids start at 901 so that the ids of customers who register (9, 10, ...) never move (users.js leaves these out when it counts).
 */
const staff = (userId, username, grants) => ({
  userId,
  username,
  role: 'STAFF',
  status: 'ACTIVE',
  email: `${username.replace(/_/g, '.')}@example.test`,
  emailVerified: true,
  staffRoles: grants.map((code) => ({ code, expiresAt: null })),
  device: 'NEW',
});

export const STAFF_FIXTURES = deepFreeze([
  staff(901, 'moderator_dina', ['MODERATOR']),
  staff(902, 'penerbit_hadi', ['RESEARCH_PUBLISHER']),
  staff(903, 'penerbit_rina', ['RESEARCH_PUBLISHER']),
  staff(904, 'ops_trading_aji', ['TRADING_OPS']),
  staff(905, 'ops_ai_maya', ['AI_OPS']),
  staff(906, 'ops_keamanan_tio', ['SECURITY_OPS']),
  staff(907, 'admin_bayu', ['ADMIN']),
  staff(908, 'staf_multi_sari', ['SUPPORT', 'MODERATOR']),
  staff(909, 'staf_lain', ['FUTURE_ROLE']),
  staff(910, 'staf_semua_peran', ['SUPPORT', 'MODERATOR', 'RESEARCH_PUBLISHER', 'TRADING_OPS', 'AI_OPS', 'SECURITY_OPS', 'COMPLIANCE', 'ADMIN']),
  staff(911, 'kepatuhan_wira', ['COMPLIANCE']),
]);

// What a grant change looks like to the next GET /me (TEST MECHANISM, like the other test hooks of the mock layer): the grants of a user, replaced. The backend reads the grants on every request, so a change is seen at once by the staff routes.
let overrides = new Map();

/** The grants of a user NOW: the replaced list when a test changed them, else the fixture's. */
export const staffGrantsOf = (user) => overrides.get(user.userId) ?? user.staffRoles;

/** @param {number} userId @param {Array<{ code: string, expiresAt: string | null }>} grants */
export function setStaffGrantsForTests(userId, grants) {
  overrides.set(userId, structuredClone(grants));
}

/** Takes one role away (POST /staff/users/{userId}/roles/{userRoleId}/revoke of the mock). */
export function revokeStaffGrant(userId, code) {
  overrides.set(userId, staffGrantsOf([...STAFF_FIXTURES, { userId: 3, staffRoles: [{ code: 'SUPPORT', expiresAt: null }] }].find((user) => user.userId === userId)).filter((grant) => grant.code !== code));
}

export function resetStaffGrants() {
  overrides = new Map();
}
