import { AppError, ERROR_CODES } from './appError.js';
import { describeAuthError } from './authErrors.js';

/**
 * The sign-in flow of the app (Batch 8e-3): login -> (code) -> identity check -> session in the store.
 *
 * Every step that touches the browser's auth cookies runs inside ONE critical section of the shared auth lock: the request, the
 * identity check (GET /me with the NEW token) and the commit to the store. So a bootstrap or a refresh can not interleave between them,
 * and nothing is committed for a context that changed. The lock is not re-entered: this flow calls the raw API (injected), never
 * the lock-taking `getAuthApi().login/verifyCode` (a second lock request from inside would wait for itself).
 *
 * Rules (FE guide §9):
 * - The generation is captured BEFORE the request and checked after every await; the store actions refuse a late commit again.
 * - A session is installed only when GET /me confirmed the identity, the user id matches the sign-in answer, and the profile has an
 *   area in the web app. Otherwise nothing is installed: no profile is invented, nothing is retried, no refresh is started.
 * - The identity check goes on the BASE transport with an explicit Bearer header: no refresh, no replay, a short timeout.
 * - The access token is never stored here (it lives in the call and then in the store, memory only). The password and the code are
 *   only passed on to the API.
 *
 * Everything is injected, so the flow knows no store, transport or lock by itself (authServices.js composes it).
 */

const ME_TIMEOUT_MS = 10_000;

const aborted = () => new AppError('The authentication context changed.', { code: ERROR_CODES.REQUEST_ABORTED });

/**
 * @param {object} deps
 * @param {Function} deps.runExclusive the shared auth lock
 * @param {{ login: Function, verifyCode: Function, me: Function }} deps.api raw API on the BASE transport
 * @param {() => { status: string, generation: number, challengeId: string | null }} deps.readContext
 * @param {(signal?: AbortSignal) => Promise<void>} deps.waitUntilChecked resolves when the session check is over
 * @param {(session: object, generation: number) => boolean} deps.commitSession
 * @param {(challenge: object, generation: number) => boolean} deps.commitChallenge
 * @param {(attemptsLeft: number, generation: number) => boolean} deps.recordAttemptsLeft
 * @param {() => boolean} deps.cancelChallenge
 * @param {() => { status: string }} deps.removeMarker the sign-out marker of this browser
 * @param {(profile: object) => boolean} deps.canOpenApp whether the profile has an area in the web app
 */
export function createSignInFlow({
  runExclusive, api, readContext, waitUntilChecked, commitSession, commitChallenge, recordAttemptsLeft, cancelChallenge, removeMarker, canOpenApp,
}) {
  const ensureCurrent = (generation, signal) => {
    if (readContext().generation !== generation || signal?.aborted) throw aborted();
  };

  async function identify(session, generation, signal) {
    const profile = await api.me({ headers: { Authorization: `Bearer ${session.accessToken}` }, signal, timeoutMs: ME_TIMEOUT_MS });
    ensureCurrent(generation, signal);
    if (profile.userId !== session.user.userId) {
      throw new AppError('The profile does not belong to the signed-in user.', { code: 'IDENTITY_MISMATCH' });
    }
    if (!canOpenApp(profile)) {
      throw new AppError('This account has no area in the web app.', { code: 'ACCOUNT_NOT_ALLOWED', status: 403 });
    }
    return profile;
  }

  function install(session, profile, generation) {
    if (!commitSession({ ...session, user: profile }, generation)) throw aborted();
    const cleanup = removeMarker();
    return cleanup.status === 'removed' ? { kind: 'signedIn' } : { kind: 'signedIn', markerCleanup: cleanup };
  }

  /**
   * @param {{ username: string, password: string, signal?: AbortSignal }} input
   * @returns {Promise<{ kind: 'signedIn' } | { kind: 'verificationRequired' }>} the store already holds the outcome
   */
  async function signIn(input = {}) {
    const { signal } = input;
    await waitUntilChecked(signal);
    const { generation, status } = readContext();
    if (status === 'authenticated' || status === 'checking') throw aborted();

    return runExclusive(async () => {
      ensureCurrent(generation, signal);
      const result = await api.login(input);
      ensureCurrent(generation, signal);
      if (result.kind === 'verificationRequired') {
        if (!commitChallenge(result.challenge, generation)) throw aborted();
        return { kind: 'verificationRequired' };
      }
      const profile = await identify(result.session, generation, signal);
      return install(result.session, profile, generation);
    }, { operation: 'login', signal });
  }

  /**
   * @param {{ challengeId: string, code: string, signal?: AbortSignal }} input
   * @returns {Promise<{ kind: 'signedIn' }>}
   */
  async function verifyDevice(input = {}) {
    const { signal, challengeId } = input;
    const { generation, status, challengeId: current } = readContext();
    // The code is only ever sent for the challenge this browser holds now.
    if (status !== 'verificationRequired' || current === null || current !== challengeId) {
      throw new AppError('There is no matching verification step.', { code: 'CODE_CHALLENGE_INVALID', status: 401 });
    }

    return runExclusive(async () => {
      ensureCurrent(generation, signal);
      let session;
      try {
        session = await api.verifyCode(input);
      } catch (error) {
        const { attemptsLeft } = describeAuthError(error);
        if (attemptsLeft !== null) recordAttemptsLeft(attemptsLeft, generation);
        throw error;
      }
      ensureCurrent(generation, signal);
      let profile;
      try {
        profile = await identify(session, generation, signal);
      } catch (error) {
        // The code is used up on the server, so this challenge can not be answered again: forget it (only if it is still the current one).
        if (error?.code !== ERROR_CODES.REQUEST_ABORTED && readContext().generation === generation) cancelChallenge();
        throw error;
      }
      return install(session, profile, generation);
    }, { operation: 'verify', signal });
  }

  /** "Change account": forget the challenge so an answer still on its way is refused. Calls no backend (this is not a logout). */
  const cancelVerification = () => cancelChallenge();

  return Object.freeze({ signIn, verifyDevice, cancelVerification });
}
