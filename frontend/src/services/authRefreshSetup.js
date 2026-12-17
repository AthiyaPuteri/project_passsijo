import { useAuthStore } from '../stores/useAuthStore.js';
import { createAuthApi } from './authApi.js';
import { getBaseTransport, readAuthSnapshot } from './authTransportSetup.js';
import { createRefreshCoordinator } from './refreshCoordinator.js';
import { createVerifiedRefresh } from './verifiedRefresh.js';
import { sessionEndReason } from './sessionPolicy.js';
import { createRefreshLock } from './refreshLock.js';
import { createSessionBootstrap } from './sessionBootstrap.js';
import { readSignOutMarker } from './signOutMarker.js';
import { createRefreshMarkerGate } from './refreshMarkerGate.js';

/**
 * The wiring of the single-flight refresh for the running app (Batch 8c-2): the real refresh call (authApi.refresh, which goes
 * through the BASE transport (no replay, Batch 8c-4) as a PUBLIC request, with the cookie as its only credential), the authentication
 * state, guarded token acceptance, and the callback for a failed shared refresh flight.
 *
 * Created on first use, so importing this file starts nothing and reads no configuration.
 */

/**
 * Write a refresh answer into the authentication store, for the generation the refresh started under.
 * Only `acceptRefreshedToken` is used: it refuses (false) unless the session is still `authenticated` AND still of that generation,
 * so an old refresh can not touch a newer session. The user of the answer must be the user of the session (another user's
 * answer is never taken); the profile and the staff roles of the store are left as they are; the end of the session is
 * the value the backend sent (absolute: a refresh does not extend it).
 * @returns {boolean} whether the token was accepted
 */
export function acceptRefreshedSession(answer, generation) {
  const state = useAuthStore.getState();
  if (!state.user || answer?.user?.userId !== state.user.userId) return false;
  return state.acceptRefreshedToken(answer.accessToken, generation, {
    accessTokenExpiresAt: answer.accessTokenExpiresAt,
    sessionExpiresAt: answer.sessionExpiresAt,
  });
}

/** Apply termination for a classified app failure without a server request. */
export function handleSessionFailure(error, context) {
  const reason = sessionEndReason(error, context);
  if (reason !== null) useAuthStore.getState().endSession(reason, context.generation);
}

/** Shared WEB auth lock. The refresh coordinator owns its acquisition for refresh and R4. */
export const appLock = createRefreshLock();

function createAppVerification(options) {
  let api;
  const getApi = () => (api ??= createAuthApi(getBaseTransport()));
  const verifier = createVerifiedRefresh({
    refresh: () => getApi().refresh(),
    me: (options) => getApi().me(options),
  }, useAuthStore.getState, () => Date.now(), options);

  useAuthStore.subscribe((state, previous) => {
    if (state.generation !== previous.generation) verifier.clear();
  });
  return verifier;
}

export const { bootstrapSession, retryBootstrapVerification } = createSessionBootstrap({
  getContext: () => {
    const { status, generation } = useAuthStore.getState();
    return { status, generation };
  },
  runExclusive: appLock.runExclusive,
  readMarker: readSignOutMarker,
  verifier: createAppVerification({ bootstrap: true }),
  acceptSession: (session, generation) => useAuthStore.getState().acceptBootstrappedSession(session, generation),
  completeBootstrap: (status, generation) => useAuthStore.getState().completeBootstrap(status, generation),
});

const assertNoPendingSignOut = createRefreshMarkerGate(readSignOutMarker);

let appCoordinator = null;
let verification = null;

function getVerification() {
  return verification ??= createAppVerification();
}

export function readSignOutContext() {
  const { status, generation, user } = useAuthStore.getState();
  return { status, generation, userId: user?.userId };
}

export function endSignOutContext(reason, generation) {
  return useAuthStore.getState().endSession(reason, generation, { explicitSignOut: reason !== 'REFRESH_USER_MISMATCH' });
}

// Share the refresh failure hold without entering the coordinator or acquiring the lock again.
export function recordSignOutRefreshFailure(error, generation) {
  getVerification().recordRefreshFailure(error, generation);
}

export function getRefreshCoordinator() {
  if (appCoordinator === null) {
    appCoordinator = createRefreshCoordinator({
      refresh: (context) => {
        assertNoPendingSignOut(); // inside the coordinator's critical section: the lock is held and the generation was just re-checked
        return getVerification().run(context);
      },
      getAuth: readAuthSnapshot,
      accept: acceptRefreshedSession,
      runExclusive: appLock.runExclusive,
      onFailure: handleSessionFailure,
    });
  }
  return appCoordinator;
}
