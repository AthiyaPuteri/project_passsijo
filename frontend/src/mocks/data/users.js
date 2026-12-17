import { deepFreeze } from './freeze.js';
import { USER_ID } from './anchor.js';

/**
 * The demo user: GET /api/v1/me (schema Profile = User + staffRoles).
 * Fictional person; the e-mail uses the reserved ".test" top-level domain, so it can never be real.
 * No password, token or other credential exists anywhere in the mock layer.
 */
export const user = deepFreeze({
  userId: USER_ID,
  username: 'raka_demo',
  role: 'CUSTOMER',
  status: 'ACTIVE',
  email: 'raka.demo@example.test',
  emailVerified: true,
  staffRoles: [],
});
