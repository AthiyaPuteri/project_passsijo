import { translate } from '../../i18n/translate.js';
import { AUTH_MESSAGES } from './messages.js';
import { noticeMessage } from '../../utils/sessionNotice.js';

/**
 * What the screen shows for the result of the explicit sign-out service (services/signOutService.js, Batch 8c-5f). Pure: no React, no store. The language is the last argument (Indonesian when it is left out).
 * The result is read as it is, not collapsed to success/failure:
 *
 *   done         the local session ended (localCleared). Nothing is shown here: the route guard takes the user to /login, where the
 *                notice the store holds says what happened ("Anda sudah keluar", or that the server has not confirmed it).
 *   superseded   the request belonged to a context that is no longer current (another session replaced it, or it ended meanwhile).
 *                Nothing is shown and nothing is touched: the old answer says nothing about the new session.
 *   notStarted   no logout was sent and nothing was cleared (no lock, or the browser's storage refuses): the user is still signed in. A safe message says so.
 *
 * The text never carries a token, cookie, stack, server message or request id.
 *
 * @param {{ serverConfirmed?: unknown, localCleared?: unknown, logoutStarted?: unknown, error?: { code?: string } } | null | undefined} result
 * @returns {{ kind: 'done' | 'superseded' | 'notStarted', message: string | null }}
 */

const NOT_STARTED = Object.freeze({
  SIGN_OUT_MARKER_BLOCKED: 'exit.SIGN_OUT_MARKER_BLOCKED',
  SIGN_OUT_MARKER_READ_FAILED: 'exit.storage',
  SIGN_OUT_MARKER_WRITE_FAILED: 'exit.storage',
  REFRESH_LOCK_UNAVAILABLE: 'exit.unsafe',
  AUTH_LOCK_UNAVAILABLE: 'exit.unsafe',
  REQUEST_TIMEOUT: 'exit.REQUEST_TIMEOUT',
});
const say = (language, key) => translate(AUTH_MESSAGES, language, key, { stillIn: translate(AUTH_MESSAGES, language, 'stillIn') });

export function describeExit(result, language = 'id') {
  if (result?.localCleared === true) return { kind: 'done', message: null };
  if (result?.logoutStarted === true) return { kind: 'superseded', message: null };
  const code = result?.error?.code;
  // The context changed before anything was sent (no abort signal is passed, so this is the only source of an abort).
  if (code === 'REQUEST_ABORTED') return { kind: 'superseded', message: null };
  return { kind: 'notStarted', message: say(language, Object.hasOwn(NOT_STARTED, code ?? '') ? NOT_STARTED[code] : 'exit.generic') };
}

/**
 * What /login shows for the notice the store keeps about how the last session ended (prototype s33). Only the two kinds the
 * explicit sign-out produces are read here, by their KIND, never "anything that is not a session-ended notice":
 *
 *   signedOut            the user ended it. SIGNED_OUT: "Anda sudah keluar." + the orders note (no claim about other devices).
 *                        SESSION_ENDED: the server had already ended it; its own words, no orders note, no claim about cookies.
 *   signOutUnconfirmed   the app is signed out but the server has not confirmed it: a warning, never the plain success text.
 *   sessionEnded         the guard's dialog, not this screen's.   anything else: nothing.
 *
 * @param {{ kind?: unknown, reason?: unknown, message?: unknown } | null | undefined} notice
 * @returns {{ tone: 'info' | 'warning', title: string, detail?: string } | null}
 */
export function describeExitNotice(notice, language = 'id') {
  if (typeof notice?.message !== 'string' || notice.message === '') return null;
  const title = noticeMessage(notice, language) ?? notice.message;
  const detail = translate(AUTH_MESSAGES, language, 'ordersNote');
  if (notice.kind === 'signOutUnconfirmed') return { tone: 'warning', title, detail };
  if (notice.kind === 'signedOut') {
    return notice.reason === 'SIGNED_OUT' ? { tone: 'info', title, detail } : { tone: 'info', title };
  }
  return null;
}
