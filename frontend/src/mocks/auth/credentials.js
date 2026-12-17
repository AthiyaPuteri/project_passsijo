/**
 * The ONLY credentials of the mock authentication. Both are made up, are valid for every mock user, and exist only in
 * the mock layer (src/mocks), which a development server loads and a build never contains.
 *
 * - They are not passwords or codes of any real system, and must never be used outside the mock.
 * - Nothing in the application may import this file; a test checks that.
 * - Nothing here is ever logged.
 *
 * Documented as assumption A32 in docs/mock-assumptions.md (how to sign in against the mock).
 */
export const MOCK_ONLY_SIGN_IN_PHRASE = 'mock-only-sign-in-phrase';

/** The one e-mailed code the mock accepts (the backend sends a random 6-digit code). */
export const MOCK_ONLY_VERIFICATION_CODE = '424242';

export const isMockSignInPhrase = (candidate) => typeof candidate === 'string' && candidate === MOCK_ONLY_SIGN_IN_PHRASE;
export const isMockVerificationCode = (candidate) => typeof candidate === 'string' && candidate === MOCK_ONLY_VERIFICATION_CODE;
