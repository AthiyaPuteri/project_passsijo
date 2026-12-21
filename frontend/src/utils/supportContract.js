import { isValidId } from './identifiers.js';

/**
 * Pure helpers for the READ side of the customer Support (Batch 19b). Source of the contract: backend/docs/openapi.yaml (read only): schema SupportCase, GET /support/cases (page, pageSize) and GET /support/cases/{caseId}.
 * Anything the contract does not give is dropped; a field that must be there but is missing or of the wrong kind makes the whole answer unreadable (TypeError), never a guess.
 * Text is kept as text (React escapes it; nothing is parsed as HTML or Markdown). No React, no store, no network.
 *
 * What the customer never gets, and so is never kept here even if an answer carried it: staff names, the assigned agent, INTERNAL notes (a message with a `visibility` other than CUSTOMER is dropped), deadlines of resolution, the SLA policy.
 * ASUMSI (not in the contract): the length limits below are the limits of what a create request may hold (subject 400, message 4000); an answer longer than that is not what the server stores.
 */
export const SUPPORT_CATEGORIES = Object.freeze(['ACCOUNT', 'TRADING', 'FUNDING', 'TECHNICAL', 'AI', 'COMMUNITY', 'APPEAL', 'OTHER']);
export const SUPPORT_PRIORITIES = Object.freeze(['LOW', 'NORMAL', 'HIGH', 'URGENT']);
export const SUPPORT_STATUSES = Object.freeze(['OPEN', 'ASSIGNED', 'RESOLVED', 'CLOSED']);
export const SUPPORT_AUTHOR_TYPES = Object.freeze(['CUSTOMER', 'STAFF']);
export const MAX_SUPPORT_PAGE_SIZE = 100;
const MAX_SUBJECT = 400;
const MAX_BODY = 4000;
const MAX_CASE_NUMBER = 40;
const MAX_MESSAGES = 1000;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function fail(message) {
  throw new TypeError(`Invalid support data: ${message}`);
}

function instant(value, name) {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) fail(`${name} must be a time`);
  return value;
}

const optionalInstant = (value, name) => (value === null || value === undefined ? null : instant(value, name));

function optionalId(value, name) {
  if (value === null || value === undefined) return null;
  if (!isValidId(value)) fail(`${name} must be a positive whole number or null`);
  return value;
}

/** One message of a case, or null when it is not for the customer (INTERNAL). */
function normalizeMessage(raw) {
  if (!isObject(raw)) fail('a message must be an object');
  if (raw.visibility !== undefined && raw.visibility !== 'CUSTOMER') return null;
  if (!isValidId(raw.messageId)) fail('messageId must be a positive whole number');
  if (!SUPPORT_AUTHOR_TYPES.includes(raw.authorType)) fail('authorType is not one of the contract values');
  if (typeof raw.body !== 'string' || raw.body === '' || raw.body.length > MAX_BODY) fail('body must be text');
  return { messageId: raw.messageId, authorType: raw.authorType, body: raw.body, createdAt: instant(raw.createdAt, 'createdAt') };
}

/**
 * One SupportCase.
 * @param {unknown} raw
 * @param {{ withMessages?: boolean }} [options] `withMessages`: a single-case answer, which must carry `messages`; in a list the messages are not part of the contract and are dropped
 */
export function normalizeSupportCase(raw, { withMessages = false } = {}) {
  if (!isObject(raw)) fail('a case must be an object');
  if (!isValidId(raw.caseId)) fail('caseId must be a positive whole number');
  if (typeof raw.caseNumber !== 'string' || raw.caseNumber === '' || raw.caseNumber.length > MAX_CASE_NUMBER) fail('caseNumber must be text');
  if (typeof raw.subject !== 'string' || raw.subject === '' || raw.subject.length > MAX_SUBJECT) fail('subject must be text');
  if (!SUPPORT_CATEGORIES.includes(raw.category)) fail('category is not one of the contract values');
  if (!SUPPORT_PRIORITIES.includes(raw.priority)) fail('priority is not one of the contract values');
  if (!SUPPORT_STATUSES.includes(raw.status)) fail('status is not one of the contract values');
  const supportCase = {
    caseId: raw.caseId,
    caseNumber: raw.caseNumber,
    subject: raw.subject,
    category: raw.category,
    priority: raw.priority,
    status: raw.status,
    orderId: optionalId(raw.orderId, 'orderId'),
    paperTransferId: optionalId(raw.paperTransferId, 'paperTransferId'),
    openedAt: instant(raw.openedAt, 'openedAt'),
    firstResponseDueAt: optionalInstant(raw.firstResponseDueAt, 'firstResponseDueAt'),
    firstRespondedAt: optionalInstant(raw.firstRespondedAt, 'firstRespondedAt'),
    resolvedAt: optionalInstant(raw.resolvedAt, 'resolvedAt'),
  };
  if (!withMessages) return supportCase;
  if (!Array.isArray(raw.messages) || raw.messages.length > MAX_MESSAGES) fail('messages must be a list');
  const messages = raw.messages.map(normalizeMessage).filter((message) => message !== null);
  if (new Set(messages.map((message) => message.messageId)).size !== messages.length) fail('a message is listed twice');
  return { ...supportCase, messages };
}

/**
 * @param {unknown} body the JSON of GET /support/cases
 * @returns {{ items: ReturnType<typeof normalizeSupportCase>[], page: number, pageSize: number, total: number }}
 */
export function normalizeSupportCasePage(body) {
  if (!isObject(body) || !Array.isArray(body.data)) fail('data must be a list');
  const { page, pageSize, total } = body;
  if (!Number.isSafeInteger(page) || page < 1) fail('page must be a whole number of at least 1');
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_SUPPORT_PAGE_SIZE) fail('pageSize must be a whole number from 1 to 100');
  if (!Number.isSafeInteger(total) || total < 0) fail('total must be a whole number');
  const items = body.data.map((raw) => normalizeSupportCase(raw));
  if (items.length > pageSize) fail('a page holds more than pageSize cases');
  if (new Set(items.map((item) => item.caseId)).size !== items.length) fail('a case is listed twice');
  return { items, page, pageSize, total };
}

/** @param {unknown} body the JSON of GET /support/cases/{caseId} */
export const normalizeSupportCaseDetail = (body) => normalizeSupportCase(body, { withMessages: true });

// ---------------------------------------------------------------------------------------------- the WRITE side (Batch 19c)
/**
 * The request bodies of the two customer writes (OpenAPI: POST /support/cases, POST /support/cases/{caseId}/messages; backend/docs/openapi.yaml, read only), `additionalProperties: false`:
 *   open   { subject: 5..400, category: one of the seven the customer may choose, message: 1..4000 [, orderId, paperTransferId] }   (19c sends neither optional field: decision D-S5)
 *   reply  { body: 1..4000 }
 * The backend (read only) cleans the text before it counts it (Unicode NFC, line breaks, invisible characters, trimming) and counts BYTES as well as characters (the limit is the same number for both, so non-ASCII text reaches it sooner).
 * `supportTextSize` measures a text the same way, for the CHECK only: the text that is SENT is exactly what the customer typed, never changed by the app (the server cleans it).
 * ASUMSI: that the measure above is what the server applies. A text the server still refuses is a 400 and is shown as such.
 */
export const SUPPORT_CUSTOMER_CATEGORIES = Object.freeze(['ACCOUNT', 'TRADING', 'FUNDING', 'TECHNICAL', 'AI', 'COMMUNITY', 'OTHER']); // not APPEAL: it needs a moderation action
export const SUBJECT_LIMITS = Object.freeze({ min: 5, max: 400 });
export const MESSAGE_LIMITS = Object.freeze({ min: 1, max: 4000 });
export const MAX_OPEN_CASES = 5;
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const bytesOf = (text) => new TextEncoder().encode(text).length;

/** @returns {{ chars: number, bytes: number }} the size of the text after the cleaning the server does (for the check only) */
export function supportTextSize(text) {
  const cleaned = String(text).normalize('NFC').replace(/\r\n?/g, '\n').replace(INVISIBLE, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { chars: [...cleaned].length, bytes: bytesOf(cleaned) };
}

/** @returns {string | null} the problem of a text for a field with these limits, or null */
export function supportTextProblem(text, { min, max }) {
  if (typeof text !== 'string') return 'empty';
  const { chars, bytes } = supportTextSize(text);
  if (chars < min) return 'short';
  if (chars > max || bytes > max) return 'long';
  return null;
}

const hasOnly = (value, keys) => isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
const textFits = (text, limits) => typeof text === 'string' && supportTextProblem(text, limits) === null;

/** The body of POST /support/cases as 19c sends it: exactly subject, category, message. */
export const isOpenCaseBody = (body) => hasOnly(body, ['subject', 'category', 'message'])
  && textFits(body.subject, SUBJECT_LIMITS) && SUPPORT_CUSTOMER_CATEGORIES.includes(body.category) && textFits(body.message, MESSAGE_LIMITS);

/** The body of POST /support/cases/{caseId}/messages: exactly body. */
export const isReplyBody = (body) => hasOnly(body, ['body']) && textFits(body.body, MESSAGE_LIMITS);
