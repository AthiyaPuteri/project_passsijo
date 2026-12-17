import { create } from 'zustand';
import { createSessionNotice } from '../utils/sessionNotice.js';
import { normalizeChallenge, normalizeProfile, normalizeUser, parseSessionTimes } from '../utils/authContract.js';

/**
 * Authentication state, in memory only (FE guide §7.1, §7.4, §9.1, §9.3).
 *
 * Status (FE guide §9.1):
 *   checking                the session has not been checked yet: no private page may render
 *   anonymous               nobody is signed in
 *   verificationRequired    the password was right and a code was e-mailed: the code screen is next
 *   authenticated           a session exists (profile and token are kept here)
 *   temporarilyUnavailable  the session could not be checked because the service did not answer
 *
 * What is kept, and only in memory (no persist middleware, no localStorage, no sessionStorage):
 *   user                 the checked profile (utils/authContract.js)
 *   accessToken          the short-lived Bearer token
 *   accessTokenExpiresAt when that token ends (UTC)
 *   sessionExpiresAt     when the whole session ends (UTC; the backend's refreshTokenExpiresAt is absolute)
 *   challenge            context of the code screen (challengeId, masked address, expiry, attempts left)
 * Never kept: the password, the e-mailed code, the refresh token (an HttpOnly cookie that JavaScript can not read).
 *
 * `generation` identifies the authentication context. It goes up whenever the context changes and never goes down.
 * Asynchronous work remembers the generation it started under; the actions that accept a late result take it as an
 * argument and refuse it when it is no longer current.
 *
 * This module imports no HTTP client and no service (FE guide §4.1). It makes no request: the auth flow (later
 * batches) calls the API and records the outcome here.
 */

/** The statuses from which a sign-in step may start and finish (not `checking`: the session check comes first; not `authenticated`). */
const SIGN_IN_STATUSES = Object.freeze(['anonymous', 'verificationRequired', 'temporarilyUnavailable']);

export const AUTH_STATUSES = Object.freeze(['checking', 'anonymous', 'verificationRequired', 'authenticated', 'temporarilyUnavailable']);

const initialState = () => ({
  status: 'checking',
  user: null,
  accessToken: null,
  accessTokenExpiresAt: null,
  sessionExpiresAt: null,
  challenge: null,
  sessionNotice: null,
  generation: 0,
});

/** Everything private forgotten, with the generation raised by one. */
const emptyContext = (state, status) => ({
  status,
  user: null,
  accessToken: null,
  accessTokenExpiresAt: null,
  sessionExpiresAt: null,
  challenge: null,
  sessionNotice: null,
  generation: state.generation + 1,
});

function sessionContext({ user, accessToken, accessTokenExpiresAt, sessionExpiresAt } = {}, requireProfile = false) {
  if (typeof accessToken !== 'string' || accessToken.trim() === '') throw new TypeError('accessToken must be a non-empty string.');
  const times = parseSessionTimes({ accessTokenExpiresAt, sessionExpiresAt });
  const safeUser = requireProfile || Array.isArray(user?.staffRoles) ? normalizeProfile(user) : normalizeUser(user);
  return {
    status: 'authenticated', user: safeUser, accessToken, ...times, challenge: null, sessionNotice: null,
  };
}

function isBootstrapContext(state, generation) {
  return state.generation === generation && (state.status === 'checking' || state.status === 'temporarilyUnavailable');
}

export const useAuthStore = create((set, get) => ({
  ...initialState(),

  /** A new check of the session starts (for example "try again" after temporarilyUnavailable). */
  startChecking() {
    set((state) => (state.status === 'checking' ? state : emptyContext(state, 'checking')));
  },

  /**
   * A session was established (the context changed, so the generation goes up).
   * @param {{ user: object, accessToken: string, accessTokenExpiresAt: string, sessionExpiresAt: string }} session
   *   `user` is a User (from the sign-in answer: staff roles not loaded yet, `staffRoles: null`) or a Profile.
   */
  setSession(session) {
    const context = sessionContext(session);
    set((state) => ({ ...context, generation: state.generation + 1 }));
  },

  /**
   * The password was right and a code was e-mailed (the answer 202 CODE_REQUIRED). The context changes.
   * @param {object} challenge the CodeRequired answer; only the fields of the contract are kept
   */
  requireVerification(challenge) {
    const safeChallenge = normalizeChallenge(challenge);
    set((state) => ({ ...emptyContext(state, 'verificationRequired'), challenge: safeChallenge }));
  },

  /**
   * A sign-in step (login answer 202) left a challenge, for the context that STARTED the step. Refused (false) when the
   * context changed meanwhile (another sign-in, a bootstrap, a cancel) or a session is already open.
   * @param {object} challenge the CodeRequired answer; only the fields of the contract are kept
   * @param {number} expectedGeneration the generation the sign-in step started under
   */
  acceptChallenge(challenge, expectedGeneration) {
    const state = get();
    if (state.generation !== expectedGeneration || !SIGN_IN_STATUSES.includes(state.status)) return false;
    let safeChallenge;
    try {
      safeChallenge = normalizeChallenge(challenge);
    } catch {
      return false;
    }
    set({ ...emptyContext(state, 'verificationRequired'), challenge: safeChallenge });
    return true;
  },

  /**
   * A sign-in (login 200, or the right code) produced a session whose profile (with staff roles) was VERIFIED with GET /me.
   * Applied only for the context that started the step: any other generation, or an open session, is refused (false).
   * @param {{ user: object, accessToken: string, accessTokenExpiresAt: string, sessionExpiresAt: string }} session `user` is a Profile
   * @param {number} expectedGeneration
   */
  acceptSignedInSession(session, expectedGeneration) {
    const state = get();
    if (state.generation !== expectedGeneration || !SIGN_IN_STATUSES.includes(state.status)) return false;
    let context;
    try {
      context = sessionContext(session, true);
    } catch {
      return false;
    }
    set({ ...context, generation: expectedGeneration + 1 });
    return true;
  },

  /** "Change account": forget the challenge (and so refuse any answer still on its way). Only while a code is expected. @returns {boolean} */
  cancelVerification() {
    const state = get();
    if (state.status !== 'verificationRequired') return false;
    set(emptyContext(state, 'anonymous'));
    return true;
  },

  /** A wrong code left fewer attempts. Refused when the challenge is not the current one. @returns {boolean} */
  updateAttemptsLeft(attemptsLeft, startedAtGeneration) {
    const state = get();
    if (state.status !== 'verificationRequired' || state.challenge === null || state.generation !== startedAtGeneration) return false;
    if (!Number.isInteger(attemptsLeft) || attemptsLeft < 0 || attemptsLeft > 20) return false;
    set({ challenge: Object.freeze({ ...state.challenge, attemptsLeft }) });
    return true;
  },

  /**
   * A refresh produced a new access token for the SAME session. The result is applied only when the caller still
   * belongs to the generation it started under and the session is still open: a refresh that started before a
   * sign-out must not bring the session back (FE guide §9.3).
   * @param {string} accessToken
   * @param {number} startedAtGeneration
   * @param {{ accessTokenExpiresAt?: string, sessionExpiresAt?: string }} [times] new end times, when the answer has them
   * @returns {boolean} whether the token was accepted
   */
  acceptRefreshedToken(accessToken, startedAtGeneration, times = {}) {
    const state = get();
    if (state.status !== 'authenticated' || state.generation !== startedAtGeneration) return false;
    if (typeof accessToken !== 'string' || accessToken.trim() === '') return false;
    let parsed;
    try {
      parsed = parseSessionTimes({
        accessTokenExpiresAt: times.accessTokenExpiresAt ?? state.accessTokenExpiresAt,
        sessionExpiresAt: times.sessionExpiresAt ?? state.sessionExpiresAt,
      });
    } catch {
      return false;
    }
    set({ accessToken, accessTokenExpiresAt: parsed.accessTokenExpiresAt, sessionExpiresAt: parsed.sessionExpiresAt });
    return true;
  },

  /**
   * Replace the profile of the current session (for example the answer of GET /me, which carries the staff roles).
   * Same session, same generation. @returns {boolean}
   */
  updateUser(user, startedAtGeneration) {
    const state = get();
    if (state.status !== 'authenticated' || state.generation !== startedAtGeneration) return false;
    const safeUser = Array.isArray(user?.staffRoles) ? normalizeProfile(user) : normalizeUser(user);
    if (state.user && safeUser.userId !== state.user.userId) return false; // another user is never swapped in silently
    set({ user: safeUser });
    return true;
  },

  /** Settle only the bootstrap context that started this work. A pause preserves its verification generation. */
  completeBootstrap(status, expectedGeneration) {
    const state = get();
    if (!isBootstrapContext(state, expectedGeneration)) return false;
    if (status === 'temporarilyUnavailable') {
      if (state.status !== status) set({ ...emptyContext(state, status), generation: expectedGeneration });
    } else if (status === 'anonymous') {
      set(emptyContext(state, status));
    } else return false;
    return true;
  },

  /** Install a verified Profile and the new token together, only for the original bootstrap generation. */
  acceptBootstrappedSession(session, expectedGeneration) {
    const state = get();
    if (!isBootstrapContext(state, expectedGeneration)) return false;
    let context;
    try {
      context = sessionContext(session, true);
    } catch {
      return false;
    }
    set({ ...context, generation: expectedGeneration + 1 });
    return true;
  },

  /** The startup check found no session (not signed in). A change of context only if there was something to change. */
  markAnonymous() {
    set((state) => (state.status === 'anonymous' ? state : emptyContext(state, 'anonymous')));
  },

  /** The session could not be checked because the service did not answer. Private data is hidden meanwhile. */
  markUnavailable() {
    set((state) => (state.status === 'temporarilyUnavailable' ? state : emptyContext(state, 'temporarilyUnavailable')));
  },

  /** End only the authenticated context that observed this failure, with one atomic state update. */
  endSession(reason, expectedGeneration, noticeOptions) {
    const state = get();
    if (state.status !== 'authenticated' || state.generation !== expectedGeneration) return false;
    const context = emptyContext(state, 'anonymous');
    const sessionNotice = createSessionNotice(reason, context.generation, noticeOptions);
    if (sessionNotice === null) return false;
    set({ ...context, sessionNotice });
    return true;
  },

  /** Consume the notice only for the anonymous generation that owns it. */
  consumeSessionNotice(expectedGeneration) {
    const state = get();
    if (state.status !== 'anonymous' || state.generation !== expectedGeneration || state.sessionNotice?.generation !== expectedGeneration) return null;
    set({ sessionNotice: null });
    return state.sessionNotice;
  },

  /** Sign-out, or the server ended the session: forget everything and invalidate all work in flight. */
  clearSession() {
    set((state) => emptyContext(state, 'anonymous'));
  },
}));

export const selectIsAuthenticated = (state) => state.status === 'authenticated';

/** Test helper: back to the initial state (generation included). Not for application code. */
export function resetAuthStoreForTests() {
  useAuthStore.setState(initialState());
}
