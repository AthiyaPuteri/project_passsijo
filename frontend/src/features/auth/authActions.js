import { getAuthApi, getSignInFlow } from '../../services/authServices.js';

/**
 * The only door from the sign-in screens to the authentication service (Batch 8e-3). The screens (LoginPage, VerifyDevicePage) know
 * nothing of services; the route elements in src/app pass these functions as their `onSubmit`.
 *
 * Each function resolves when the flow took the step as far as it goes (the store holds the outcome: a challenge, or a verified
 * session) and rejects with the AppError of the failed attempt. They navigate nowhere: the route elements and the sign-in redirect do.
 */

/** @param {{ username: string, password: string, signal: AbortSignal }} input @returns {Promise<{ kind: 'signedIn' | 'verificationRequired' }>} */
export const submitCredentials = (input) => getSignInFlow().signIn(input);

/** @param {{ challengeId: string, code: string, signal: AbortSignal }} input */
export const submitCode = (input) => getSignInFlow().verifyDevice(input);

/** "Change account" and every way back to the password step: forget the challenge. No request, no logout. */
export const leaveVerification = () => {
  getSignInFlow().cancelVerification();
};

/**
 * "Keluar" (Batch 8f-1): the application-facing explicit sign-out of getAuthApi(). The service owns the whole lifecycle (shared lock,
 * fresh refresh and GET /me, marker, one logout request, local termination); the UI only asks and reads the result.
 * It never rejects: a failure before the request comes back as a result with `logoutStarted: false`.
 * @returns {Promise<{ serverConfirmed: true | 'alreadyEnded' | 'unknown', localCleared: boolean, logoutStarted: boolean, error?: object, warning?: string, markerCleanup?: object }>}
 */
export const performExit = (options) => getAuthApi().signOut(options);

