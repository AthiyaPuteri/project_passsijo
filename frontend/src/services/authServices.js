import { AppError, ERROR_CODES } from './appError.js';
import { canOpenWebApp } from '../utils/authContract.js';
import { createAuthApi } from './authApi.js';
import { createAuthTransport } from './authTransport.js';
import { appLock, endSignOutContext, getRefreshCoordinator, handleSessionFailure, readSignOutContext, recordSignOutRefreshFailure } from './authRefreshSetup.js';
import { getAppClient, getBaseTransport, readAuthSnapshot } from './authTransportSetup.js';
import { createSignInFlow } from './signInFlow.js';
import { cancelChallenge, commitChallenge, commitSession, readSignInContext, recordAttemptsLeft, waitUntilChecked } from './signInSetup.js';
import { readSignOutMarker, removeSignOutMarker, writeSignOutMarker } from './signOutMarker.js';
import { createSignOutService } from './signOutService.js';

/**
 * The composition root of the authentication services of the running app (Batch 8c-4). Order of the layers, each one built
 * only from the ones below it, so no module imports one that imports it back:
 *
 *   1. HTTP client                        authTransportSetup.js  getAppClient()
 *   2. base transport (no replay)         authTransportSetup.js  getBaseTransport()
 *   3. auth service for the refresh call  authRefreshSetup.js    (private to the coordinator)
 *   4. single-flight, cross-tab refresh   authRefreshSetup.js    getRefreshCoordinator()
 *   5. app transport (refresh + replay)   here                   getAuthTransport()  <- the one for every authenticated request
 *   6. app auth service                   here                   getAuthApi()
 *   7. sign-in flow (login, code, /me)    here                   getSignInFlow()  <- what the sign-in screens call (Batch 8e-3)
 *
 * The refresh is injected into the transport as a callback; the transport never imports the coordinator. The refresh call itself
 * goes through the base transport (layer 2), so a refresh can not start a refresh. Created on first use: importing this file
 * reads no configuration and starts nothing.
 */

let appTransport = null;
let appAuthApi = null;
let appSignInFlow = null;

/** The transport for every authenticated (and public) request of the app: Bearer, refresh on TOKEN_EXPIRED, one replay of a read. */
export function getAuthTransport() {
  if (appTransport === null) {
    appTransport = createAuthTransport({
      client: getAppClient(),
      getAuth: readAuthSnapshot,
      blockCookieOperations: true,
      onSessionFailure: handleSessionFailure,
      refreshSession: (options) => getRefreshCoordinator().refreshSession(options),
    });
  }
  return appTransport;
}

function runSignInOperation(operation, request, input) {
  const { generation } = readAuthSnapshot();
  const ensureCurrent = () => {
    if (readAuthSnapshot().generation !== generation) {
      throw new AppError('The authentication context changed.', { code: ERROR_CODES.REQUEST_ABORTED });
    }
  };

  return appLock.runExclusive(async () => {
    ensureCurrent();
    const result = await request(input);
    ensureCurrent();
    if (operation === 'login' && result.kind !== 'signedIn') return result;
    const markerCleanup = removeSignOutMarker();
    return markerCleanup.status === 'removed' ? result : { ...result, markerCleanup };
  }, { operation, signal: input?.signal });
}

/** Public authentication service. Explicit sign-out owns the complete critical section. */
export function getAuthApi() {
  if (appAuthApi === null) {
    const core = createAuthApi(getBaseTransport());
    const { me } = createAuthApi(getAuthTransport());
    appAuthApi = Object.freeze({
      login: (input) => runSignInOperation('login', core.login, input),
      verifyCode: (input) => runSignInOperation('verify', core.verifyCode, input),
      me,
      signOut: createSignOutService({
        runExclusive: appLock.runExclusive,
        api: core,
        marker: { read: readSignOutMarker, write: writeSignOutMarker, remove: removeSignOutMarker },
        getContext: readSignOutContext,
        endSession: endSignOutContext,
        recordRefreshFailure: recordSignOutRefreshFailure,
      }),
    });
  }
  return appAuthApi;
}

/**
 * The sign-in flow for the screens (login, code, identity check, session in the store), Batch 8e-3. It runs the whole step in ONE
 * critical section of the same lock as getAuthApi() and the refresh, on the raw API of the BASE transport (the lock-taking login
 * and verifyCode of getAuthApi() are the same two calls, but they release the lock before the identity check and the commit).
 */
export function getSignInFlow() {
  if (appSignInFlow === null) {
    appSignInFlow = createSignInFlow({
      runExclusive: appLock.runExclusive,
      api: createAuthApi(getBaseTransport()),
      readContext: readSignInContext,
      waitUntilChecked,
      commitSession,
      commitChallenge,
      recordAttemptsLeft,
      cancelChallenge,
      removeMarker: removeSignOutMarker,
      canOpenApp: (profile) => canOpenWebApp(profile),
    });
  }
  return appSignInFlow;
}
