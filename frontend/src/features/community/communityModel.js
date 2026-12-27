import { wordsIn } from '../../i18n/translate.js';
import { formatInstant } from '../../utils/dates.js';
import { fieldLabel, POST_LIMITS } from '../../utils/postContract.js';
import { describeWriteError } from '../profile/profileModel.js';
import { COMMUNITY_MESSAGES } from './messages.js';

/**
 * Words of the community screens. Pure: no React, no store, no request. Nothing of the server's own error text is ever shown.
 * The words are in messages.js, in both languages; every function takes the language last, Indonesian when it is left out.
 */

const GONE = 'refuse.gone';
const LOCKED = 'refuse.locked';

const REFUSALS = {
  TOO_MANY_POSTS: 'refuse.TOO_MANY_POSTS',
  SERVICE_PAUSED: 'refuse.SERVICE_PAUSED',
  BLOCKED: 'refuse.BLOCKED',
  POST_NOT_FOUND: GONE,
  POST_NOT_PUBLISHED: GONE,
  CANNOT_REPLY_TO_REPLY: 'refuse.CANNOT_REPLY_TO_REPLY',
  NOT_YOUR_POST: LOCKED,
  POST_NOT_EDITABLE: LOCKED,
};

/** A picture that was uploaded but can not be attached (any more): it is said at the picture, where it can be changed. */
const PICTURE_CODES = ['FILE_NOT_USABLE', 'FILE_ALREADY_USED', 'FILE_NOT_FOUND', 'FILE_WRONG_PURPOSE', 'FILE_UNAVAILABLE', 'FILE_MISSING'];

/** Why a picture could not be uploaded (POST /uploads). Nothing of the server's own text is shown. */
const UPLOAD_REFUSALS = ['FILE_TOO_LARGE', 'EMPTY_FILE', 'UNSUPPORTED_FILE_TYPE', 'FILE_TYPE_MISMATCH', 'TOO_MANY_UPLOADS', 'UPLOADS_DISABLED', 'SERVICE_PAUSED'];

/**
 * @param {any} error the failure of POST /uploads
 * @param {string} [language]
 */
export function describeUploadProblem(error, language = 'id') {
  const say = wordsIn(COMMUNITY_MESSAGES, language);
  if (UPLOAD_REFUSALS.includes(error?.code)) return say(`upload.${error.code}`);
  if (['PROFILE_REQUIRED', 'CUSTOMERS_ONLY', 'TOKEN_EXPIRED'].includes(error?.code)) return describeWriteError(error, language);
  return say('upload.failed');
}

/** The fields whose problem the server can name: an unknown topic or stock, or a text the server does not take. */
const UNKNOWN = ['topics', 'symbols'];

function describeRestriction(error, say, language) {
  let end;
  try {
    end = formatInstant(error.details?.values?.until, { language }); // null: no end is known
  } catch {
    end = null;
  }
  return end === null ? say('restricted') : say('restrictedUntil', { end });
}

/**
 * The failure of sending a post, a reply or an edit, per field; `form` when it is about none of them.
 * @param {any} error
 * @param {'post' | 'reply' | 'edit'} what
 * @param {string} [language]
 */
export function describeWritingProblem(error, what, language = 'id') {
  const say = wordsIn(COMMUNITY_MESSAGES, language);
  const problems = {};
  for (const issue of error?.details?.fieldErrors ?? []) {
    const field = String(issue.field ?? '').split('.')[0]; // the server names one code or topic of a list: "symbols.0"
    if (UNKNOWN.includes(field)) problems[field] = say(`unknown.${field}`);
    else if (field === 'attachments') problems.attachments = say('pictureRefused');
    else if (field === 'researchLinks') problems.researchLinks = say('researchRefused');
    else if (Object.hasOwn(POST_LIMITS, field)) problems[field] = say('fieldRefused', { label: fieldLabel(field, language) });
  }
  if (Object.keys(problems).length > 0) return problems;
  if (error?.code === 'COMMUNITY_RESTRICTED') return { form: describeRestriction(error, say, language) };
  if (PICTURE_CODES.includes(error?.code)) return { attachments: say('pictureRefused') };
  if (Object.hasOwn(REFUSALS, error?.code ?? '')) return { form: say(REFUSALS[error.code]) };
  // An answer got lost and the list holds a post or reply that says the same (Batch 20c, COM-03): a candidate, never "it was sent".
  if (error?.outcomeUncertain) return { form: say(error.candidatePostId !== undefined && ['post', 'reply'].includes(what) ? `candidate.${what}` : `uncertain.${what}`) };
  if (['PROFILE_REQUIRED', 'CUSTOMERS_ONLY', 'TOKEN_EXPIRED'].includes(error?.code) || error?.status === 429) return { form: describeWriteError(error, language) };
  return { form: say(`failed.${what}`) };
}

/**
 * What became of something that was just sent: at once visible, or first looked at by a moderator.
 * @param {object} post
 * @param {'post' | 'reply' | 'edit'} what
 * @param {string} [language]
 */
export function describeSent(post, what, language = 'id') {
  const held = post.status !== 'PUBLISHED';
  return wordsIn(COMMUNITY_MESSAGES, language)(`sent.${what}${held ? 'Held' : ''}`);
}

/** The feed with nothing in it, by what was asked for. */
export function describeEmptyFeed({ scope, topic }, language = 'id') {
  const say = wordsIn(COMMUNITY_MESSAGES, language);
  let kind = 'none';
  if (scope === 'following' && topic === null) kind = 'following';
  else if (topic !== null) kind = 'topic';
  return { title: say(`empty.${kind}.title`), description: say(`empty.${kind}.text`) };
}
