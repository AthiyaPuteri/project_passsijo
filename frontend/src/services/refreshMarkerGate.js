import { AppError } from './appError.js';

/** Codes of the gate. Both are local and pre-dispatch: no request was sent (status null, outcome not uncertain). */
export const REFRESH_SIGN_OUT_PENDING = 'REFRESH_SIGN_OUT_PENDING';
export const REFRESH_MARKER_UNAVAILABLE = 'REFRESH_MARKER_UNAVAILABLE';

/**
 * The sign-out marker gate of an ACTIVE refresh (Batch 8g-3b, FE-BE-01).
 *
 * The marker (signOutMarker.js) says that a sign-out of this BROWSER is pending or its outcome is unknown. Bootstrap and the
 * sign-out service already read it; an active refresh did not, so a tab that stayed signed in could still send POST /auth/refresh
 * (and rotate the cookie) after another tab's sign-out had an uncertain result. This gate closes that, and only that.
 *
 * It must be called INSIDE the critical section of the refresh coordinator (the shared Web Lock is already held and the
 * generation was just re-checked), immediately before the verified refresh. It takes no lock, writes nothing, removes nothing,
 * sends nothing, and keeps nothing: every call reads the marker again.
 *
 *   absent                          proceed.
 *   valid | stale | malformed       throw REFRESH_SIGN_OUT_PENDING. The session policy ends THIS tab's local session (generation-safe).
 *   unavailable (or anything else)  throw REFRESH_MARKER_UNAVAILABLE. The policy does not end the session: the storage may be back
 *                                   at the next need; nothing is sent meanwhile (fail closed).
 *
 * The marker is not a session identity. It does not prove who signed out, or that the server did anything.
 *
 * @param {() => { status: string }} readMarker readSignOutMarker
 * @returns {() => void}
 */
export function createRefreshMarkerGate(readMarker) {
  if (typeof readMarker !== 'function') throw new TypeError('createRefreshMarkerGate needs a readMarker function.');
  return function assertNoPendingSignOut() {
    let result;
    try {
      result = readMarker();
    } catch {
      result = null; // a reader that throws is storage that can not be read
    }
    const status = result?.status;
    if (status === 'absent') return;
    if (status === 'valid' || status === 'stale' || status === 'malformed') {
      throw new AppError('A sign-out is pending in this browser, so the session is not refreshed.', { code: REFRESH_SIGN_OUT_PENDING });
    }
    throw new AppError('The sign-out marker can not be read, so the session is not refreshed.', { code: REFRESH_MARKER_UNAVAILABLE });
  };
}
