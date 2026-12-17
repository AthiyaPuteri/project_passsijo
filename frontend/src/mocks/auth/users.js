import { user as demoUser } from '../data/index.js';
import { deepFreeze } from '../data/freeze.js';

/**
 * The fictional users of the mock authentication. Every address uses the reserved ".test" domain, and every person and
 * username is made up. The business dataset of Batch 5 (src/mocks/data) is not changed: `raka_demo` is the same
 * person as its `user`.
 *
 * `device` is how the (single) simulated browser stands with the account at the start:
 *   TRUSTED  signs in without a code (customers only: staff always get a code)
 *   NEW      a device the account has not used: a code is required
 *   REVOKED  removed by the owner: sign-in answers 403 DEVICE_REVOKED
 *
 * All users share one sign-in phrase (credentials.js). What each user is meant to show:
 *   raka_demo          normal customer on a trusted device              -> 200
 *   pengguna_baru      customer on a new device                         -> 202 NEW_DEVICE_SIGN_IN
 *   sinta_ops          staff (SUPPORT)                                  -> 202 STAFF_SIGN_IN at every sign-in
 *   staf_kedaluwarsa   staff whose only role has ended                  -> signs in, but the role is not active
 *   perangkat_dihapus  customer whose device was removed                -> 403 DEVICE_REVOKED
 *   tanpa_email        customer without an e-mail address               -> 403 VERIFICATION_UNAVAILABLE (needs a code)
 *   akun_tersuspensi   suspended customer                               -> 401 INVALID_CREDENTIALS
 *   sistem_internal    role SYSTEM                                      -> 401 INVALID_CREDENTIALS (never signs in)
 */

const person = (fields) => ({ status: 'ACTIVE', emailVerified: true, staffRoles: [], ...fields });

export const MOCK_USERS = deepFreeze([
  person({ ...demoUser, staffRoles: [], device: 'TRUSTED' }),
  person({ userId: 2, username: 'pengguna_baru', role: 'CUSTOMER', email: 'pengguna.baru@example.test', emailVerified: false, device: 'NEW' }),
  person({ userId: 3, username: 'sinta_ops', role: 'STAFF', email: 'sinta.ops@example.test', staffRoles: [{ code: 'SUPPORT', expiresAt: null }], device: 'NEW' }),
  person({ userId: 4, username: 'staf_kedaluwarsa', role: 'STAFF', email: 'staf.kedaluwarsa@example.test', staffRoles: [{ code: 'SUPPORT', expiresAt: '2026-11-01T00:00:00Z' }], device: 'NEW' }),
  person({ userId: 5, username: 'perangkat_dihapus', role: 'CUSTOMER', email: 'perangkat.dihapus@example.test', device: 'REVOKED' }),
  person({ userId: 6, username: 'tanpa_email', role: 'CUSTOMER', email: null, emailVerified: false, device: 'NEW' }),
  person({ userId: 7, username: 'akun_tersuspensi', role: 'CUSTOMER', status: 'SUSPENDED', email: 'akun.tersuspensi@example.test', device: 'TRUSTED' }),
  person({ userId: 8, username: 'sistem_internal', role: 'SYSTEM', email: null, emailVerified: false, device: 'TRUSTED' }),
]);

export function findMockUserById(userId) {
  return MOCK_USERS.find((candidate) => candidate.userId === userId) ?? null;
}

/** Like the backend: the name is trimmed and compared in lower case. */
export function findMockUserByUsername(username) {
  if (typeof username !== 'string') return null;
  const wanted = username.trim().toLowerCase();
  return MOCK_USERS.find((candidate) => candidate.username === wanted) ?? null;
}

/** schema User of the contract: what the sign-in answer carries. */
export function toUserResponse(user) {
  return { userId: user.userId, username: user.username, role: user.role, status: user.status, email: user.email, emailVerified: user.emailVerified };
}

/** schema Profile: User + staffRoles (only STAFF have any). The answer of GET /me. */
export function toProfileResponse(user) {
  return { ...toUserResponse(user), staffRoles: user.role === 'STAFF' ? structuredClone(user.staffRoles) : [] };
}

/** Hides most of an address, like the backend: "budi.sim@example.com" -> "b*******@example.com". */
export function maskEmail(email) {
  const at = email.lastIndexOf('@');
  if (at < 1) return '***';
  const name = email.slice(0, at);
  return `${name[0]}${'*'.repeat(Math.max(name.length - 1, 3))}${email.slice(at)}`;
}
