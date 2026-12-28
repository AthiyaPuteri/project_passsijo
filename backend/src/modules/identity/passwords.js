/**
 * Password rules and bcrypt hashing.
 *
 * - Passwords are stored only as bcrypt hashes (the database rejects anything else).
 * - bcrypt reads at most 72 bytes. Longer passwords are rejected instead of silently cut.
 * - Hashing is asynchronous, so it does not block other requests.
 * - When a username does not exist we still compare against a dummy hash, so the response time
 *   does not reveal which usernames exist.
 */
import bcrypt from 'bcrypt';
import { badRequest } from '../../shared/errors.js';

const BCRYPT_MAX_BYTES = 72;

/**
 * @param {{ cost: number, minLength: number }} options from config.auth
 */
export function createPasswordService({ cost, minLength }) {
  // Created once, on first use. Its value is never used to sign anyone in.
  let dummyHashPromise = null;
  const dummyHash = () => {
    dummyHashPromise ??= bcrypt.hash('dummy-password-for-timing-only', cost);
    return dummyHashPromise;
  };

  return {
    /** Throws VALIDATION_FAILED when the password breaks the policy. `field` is its name in the request. */
    checkPolicy(password, field = 'password') {
      const bytes = Buffer.byteLength(password, 'utf8');
      if (password.length < minLength) {
        throw badRequest('VALIDATION_FAILED', 'Please check the highlighted fields.', [
          { location: 'body', field, issue: 'TOO_SHORT', message: `Use at least ${minLength} characters.` },
        ]);
      }
      if (bytes > BCRYPT_MAX_BYTES) {
        throw badRequest('VALIDATION_FAILED', 'Please check the highlighted fields.', [
          { location: 'body', field, issue: 'TOO_LONG', message: `Use at most ${BCRYPT_MAX_BYTES} bytes.` },
        ]);
      }
    },

    /** Returns a bcrypt hash such as "$2b$12$...". */
    hash: (password) => bcrypt.hash(password, cost),

    /**
     * Compares a password with a stored hash. With no stored hash, compares with the dummy hash
     * and returns false, taking about the same time as a real check.
     */
    async verify(password, storedHash) {
      if (Buffer.byteLength(password, 'utf8') > BCRYPT_MAX_BYTES) return false;
      if (!storedHash) {
        await bcrypt.compare(password, await dummyHash());
        return false;
      }
      return bcrypt.compare(password, storedHash);
    },
  };
}
