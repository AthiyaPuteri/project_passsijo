import { NUMBER_LOCALES, sentences, translate, wordsIn } from '../../i18n/translate.js';
import { formatInstant } from '../../utils/dates.js';
import { POST_MESSAGES } from './postMessages.js';
import { PROFILE_MESSAGES } from './profileMessages.js';

/**
 * Words of the profile screens. Pure: no React, no store, no request. Nothing of the server's own error text is ever shown.
 * What is said about posts is in both languages (postMessages.js): those functions take the language last, Indonesian when it is left out.
 */

/** "Nadia P." -> "NP". */
export const initialsOf = (name) => String(name ?? '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join('').toUpperCase() || '?';

/** The calendar day of an instant in Jakarta, "14 Sep 2026". */
export const dayOf = (instant, language = 'id') => formatInstant(instant, { language }).split(',')[0];

const NUMBERS = Object.fromEntries(Object.entries(NUMBER_LOCALES).map(([language, locale]) => [language, new Intl.NumberFormat(locale)]));
export const formatCount = (value, language = 'id') => (NUMBERS[language] ?? NUMBERS.id).format(value);

/** A word of a list (badge, status, reaction, research link, report reason) in a language; undefined for a value that has none. */
const wordOf = (group) => (value, language = 'id') => (Object.hasOwn(POST_MESSAGES.id, `${group}.${value}`) ? translate(POST_MESSAGES, language, `${group}.${value}`) : undefined);

/** What a badge says. NONE has no words: most profiles have none. */
export const badgeWord = wordOf('badge');

/** What became of my own post when it is not published. Other people never get these states. */
export const statusWord = wordOf('status');

/** What the writer of a post has to know about its state; null for a post that everybody can read. The moderator's own words are there only when a person wrote them (utils/profileContract.js). */
export function describeStatus(post, language = 'id') {
  const say = wordsIn(POST_MESSAGES, language);
  const noun = say(post.parentPostId === null ? 'noun.post' : 'noun.reply');
  const reason = post.moderation?.reason ? say('note.reason', { reason: post.moderation.reason }) : '';
  if (post.status === 'HELD_FOR_REVIEW') return sentences(say('note.held', { noun }), reason);
  if (post.status !== 'PUBLISHED') return sentences(say('note.closed', { noun }), reason);
  return post.moderation?.action === 'WARN' && reason ? sentences(say('note.warned', { noun }), reason) : null;
}

/** My post or reply that can still be changed (backend: authorCanEdit). */
export const canEdit = (post) => post.isMine && (post.status === 'PUBLISHED' || post.status === 'HELD_FOR_REVIEW');

export const reactionWord = wordOf('reaction');

export const researchWord = wordOf('research');

/** The reasons a post can be reported, in the order the report dialog shows them. */
export const REPORT_REASONS = Object.freeze(['MISLEADING', 'GUARANTEED_PROFIT', 'MANIPULATION', 'SUSPECTED_INSIDER_INFORMATION', 'SPAM', 'ABUSE', 'IMPERSONATION', 'OTHER']);
export const reasonWord = wordOf('reason');

/** The failure of a read. */
export function describeReadError(error, language = 'id') {
  const say = wordsIn(POST_MESSAGES, language);
  if (error?.code === 'INVALID_RESPONSE') return say('read.invalid');
  if (error?.status === 403) return say('read.forbidden');
  if (error?.status === 429) return say('read.tooMany');
  return say('read.failed');
}

/** The refusals that have words of their own (postMessages.js, write.*). TOKEN_EXPIRED: a write is never sent again by itself (ADR 0005, D-1). */
const WRITE_ERRORS = ['PROFILE_REQUIRED', 'BLOCKED', 'CUSTOMERS_ONLY', 'PROFILE_NOT_FOUND', 'POST_NOT_FOUND', 'POST_NOT_PUBLISHED', 'REVISION_NOT_FOUND', 'ALREADY_REPORTED', 'CANNOT_REPORT_OWN_POST', 'TOKEN_EXPIRED'];

/** The failure of a change. Sending any of them again does nothing twice, so "try again" is always safe. */
export function describeWriteError(error, language = 'id') {
  const say = wordsIn(POST_MESSAGES, language);
  if (WRITE_ERRORS.includes(error?.code)) return say(`write.${error.code}`);
  if (error?.status === 429) return say('write.tooMany');
  if (error?.outcomeUncertain) return say('write.uncertain');
  return say('write.failed');
}

/** The handle refusals with words of their own (profileMessages.js, issue.*), and the fields a refusal can name (field.*). */
const HANDLE_ISSUES = ['HANDLE_RESERVED', 'HANDLE_FORMAT'];
const FIELDS = ['handle', 'displayName', 'bio'];

/** The failure of saving the form, per field; `form` when it is about none of them. */
export function describeProfileProblem(error, language = 'id') {
  const say = wordsIn(PROFILE_MESSAGES, language);
  if (error?.code === 'HANDLE_TAKEN') return { handle: say('handle.taken') };
  const problems = {};
  for (const { field, issue } of error?.details?.fieldErrors ?? []) {
    if (FIELDS.includes(field)) problems[field] = field === 'handle' && HANDLE_ISSUES.includes(issue) ? say(`issue.${issue}`) : say(`field.${field}`);
  }
  if (Object.keys(problems).length > 0) return problems;
  if (error?.code === 'HANDLE_NOT_ALLOWED') return { handle: say('field.handle') };
  return { form: describeWriteError(error, language) };
}
