import { translate } from '../../i18n/translate.js';
import { describeAuthError } from '../../services/authErrors.js';
import { PASSWORD_MAX_BYTES, USERNAME_MAX, USERNAME_MIN, registrationProblems } from '../../utils/registerContract.js';
import { formatTime } from '../../utils/dates.js';
import { AUTH_MESSAGES } from './messages.js';

const wordsOf = (language) => (key, values) => translate(AUTH_MESSAGES, language, `register.${key}`, values);
const LIMITS = { min: USERNAME_MIN, max: USERNAME_MAX };

/**
 * What the registration screen says, as pure functions (Batch 18b). No React, no network. The server's own text is never shown: every message below is
 * written here, so a proxy page or an unexpected payload can not reach the screen.
 *
 * Two rules the wording follows:
 *  - D-02 (revised 2026-12-22, at the owner's request): the form shows a strong-password checklist (passwordRules.js) whose length is the server's
 *    DEFAULT minimum, 15. A server set higher still refuses a shorter password, and that refusal is shown at the field.
 *  - D-03 / D-04 (revised the same day): the form asks the customer to tick that they agree to the Terms of Service and the Privacy Policy before the
 *    button works. The tick is NOT sent (the contract has no field for it) and records nothing: the acceptance that counts is the one recorded in the
 *    set-up steps after signing in. No legal text is shown or invented here; the two links lead to pages that say the text is not published yet.
 */

export function registerCopy(language = 'id') {
  const say = wordsOf(language);
  return Object.freeze({
    title: say('title'),
    intro: say('intro'),
    usernameHint: say('usernameHint', LIMITS),
    agree: say('agree'),
    uncertain: say('uncertain'),
  });
}

/** The words of a field's problem (register.<field>.<problem> of messages.js). */
const fieldText = (field, problem, language) => wordsOf(language)(`${field}.${problem}`, field === 'password' ? { max: PASSWORD_MAX_BYTES } : LIMITS);

/**
 * The messages of what the client itself found wrong.
 * @param {{ username?: unknown, email?: unknown, password?: unknown }} values
 * @returns {{ username?: string, email?: string, password?: string }}
 */
export function describeFormProblems(values, language = 'id') {
  const problems = registrationProblems(values);
  const messages = {};
  for (const [field, problem] of Object.entries(problems)) messages[field] = fieldText(field, problem, language);
  return messages;
}

/** Why the server refused a password (details[].issue of a 400), in words. Also for a change of the password (features/settings). */
export const describePasswordIssue = (issue, language = 'id') => fieldText('password', issue === 'TOO_LONG' ? 'tooLong' : 'tooShort', language);

/** A 429 in words, with the time to try again when the server said how long. @returns {{ message: string, retryAt: number | null }} */
export function describeTooMany(error, now, language = 'id') {
  const say = wordsOf(language);
  const seconds = Number.isInteger(error?.retryAfterSeconds) && error.retryAfterSeconds > 0 ? error.retryAfterSeconds : null;
  if (seconds === null) return { message: say('tooMany'), retryAt: null };
  const retryAt = now + seconds * 1000;
  return { message: say('tooManyUntil', { time: formatTime(new Date(retryAt).toISOString(), { language }).replace(' WIB', '') }), retryAt };
}

const FIELDS = ['username', 'email', 'password'];

/**
 * What a failed registration means for the screen.
 *
 *   kind 'aborted'      the user left; nothing to show (message is null)
 *   kind 'uncertain'    the server may have created the account (timeout, lost connection, ANY 5xx, gateway page, unreadable answer): NEVER a reason to send again by itself. The contract documents only 400, 409 and 429 for a
 *                       registration, so a 5xx is not a promise that nothing was created (REG-08, Batch 18c)
 *   kind 'fields'       the server refused the data: `fieldErrors` says which field
 *   kind 'rateLimited'  429, with the time the user may try again when the server said how long
 *   kind 'failed'       anything else
 *
 * @param {unknown} error an AppError
 * @param {number} now milliseconds (read by the caller inside an event handler)
 */
export function describeRegisterFailure(error, now, language = 'id') {
  const say = wordsOf(language);
  const info = describeAuthError(error);
  const base = { kind: 'failed', tone: 'error', message: say('failed'), fieldErrors: {}, retryAt: null, requestId: info.requestId ?? null };
  if (info.kind === 'aborted') return { ...base, kind: 'aborted', message: null };
  const status = error?.status ?? null;
  if (error?.outcomeUncertain === true || (status !== null && status >= 500)) return { ...base, kind: 'uncertain', tone: 'warning', message: say('uncertain') };

  const code = typeof error?.code === 'string' ? error.code : '';
  if (status === 409 && code === 'USERNAME_TAKEN') {
    return { ...base, kind: 'fields', message: say('usernameTaken'), fieldErrors: { username: say('usernameTakenField') } };
  }
  if (status === 409 && code === 'EMAIL_TAKEN') {
    return { ...base, kind: 'fields', message: say('emailTaken'), fieldErrors: { email: say('emailTakenField') } };
  }
  if (status === 400) {
    const fieldErrors = {};
    for (const item of error?.details?.fieldErrors ?? []) {
      if (!FIELDS.includes(item.field) || fieldErrors[item.field]) continue;
      if (item.field === 'password') fieldErrors.password = describePasswordIssue(item.issue, language);
      else fieldErrors[item.field] = item.field === 'username' ? fieldText('username', 'pattern', language) : fieldText('email', 'format', language);
    }
    const known = Object.keys(fieldErrors).length > 0;
    return { ...base, kind: 'fields', message: say(known ? 'checkMarked' : 'notAccepted'), fieldErrors };
  }
  if (status === 429) return { ...base, kind: 'rateLimited', tone: 'warning', ...describeTooMany(error, now, language) };
  return base;
}
