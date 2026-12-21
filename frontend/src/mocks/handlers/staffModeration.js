import { delay, http, HttpResponse } from 'msw';
import { authClock, findMockUserById } from '../auth/index.js';
import { apiPath, errorResponse, fieldIssue, jsonResponse, parseId, readPagination, validationError } from '../http.js';
import { addNotification } from '../notificationState.js';
import { asResponse, attachmentFile, decide, grantRestriction, queuePage, restrictionsOf, revisionView, revokeRestriction, setModerationDirectory, takeStaffModerationFault } from '../moderationState.js';
import { authenticateStaff } from './staffGate.js';

/**
 * The Staff Moderation routes of the mock (Batch 21e; OpenAPI Staff Moderation and backend/src/modules/moderation, read only). EVERY route goes through the staff gate FIRST (Bearer, STAFF, the e-mailed code step, an ACTIVE MODERATOR
 * grant: ADMIN alone is NOT enough, as in the backend), then validates the path and the body (400), then looks at the revision, restriction or user (404, 409), in the order of the backend:
 *
 *   GET  /staff/moderation/queue?page&pageSize                                          held posts first, then the longest waiting
 *   GET  /staff/moderation/revisions/{postRevisionId}                                   reports, flags, decisions, the author's restrictions, attachments
 *   GET  /staff/moderation/revisions/{postRevisionId}/attachments/{attachmentId}        a CLEAN file as a download only (409 FILE_NOT_AVAILABLE otherwise)
 *   POST /staff/moderation/revisions/{postRevisionId}/actions   { action, reason 10..400 bytes, reportId?, restriction?{ scope, durationDays? } }   201; 409 POST_REMOVED / REVISION_NOT_CURRENT
 *   GET  /staff/moderation/users/{userId}/restrictions
 *   POST /staff/moderation/users/{userId}/restrictions   { scope, reason, durationDays? }   201; 404 USER_NOT_FOUND; 409 NOT_A_CUSTOMER
 *   POST /staff/moderation/restrictions/{restrictionId}/revoke   { reason }   201; 404; 409 ALREADY_REVOKED / RESTRICTION_NOT_ACTIVE
 *
 * The posts, revisions and reports are the SAME as the customer's (communityState.js through moderationState.js). A decision changes what the customer sees by the customer's own routes (a hidden post leaves the feed, a restriction stops
 * writing); what only a moderator may read (the reporters, the flags, the decisions) is in no customer answer. The author's notification (CONTENT_MODERATED) is made at once, for the demo customer only, and never repeats the reason.
 * A write is applied ONCE per request. No Idempotency-Key. A test can make the answer of a COMMITTED write get lost, fail with a 500 or arrive unreadable (`setStaffModerationFaultForTests`).
 */
const GRANTS = ['MODERATOR'];
const ACTIONS = ['KEEP', 'HIDE', 'REMOVE', 'WARN', 'RESTRICT'];
const SCOPES = ['POSTING', 'COMMENTING'];
const DEMO_CUSTOMER_ID = 1;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const idIssue = (field) => validationError([fieldIssue('params', field, 'INVALID_ID', `${field} must be a positive whole number.`)]);

setModerationDirectory({ nowMs: () => authClock.now(), userOf: (userId) => findMockUserById(userId) });

async function readBody(request) {
  try {
    return { body: await request.json() };
  } catch {
    return { problem: validationError([fieldIssue('body', null, 'INVALID_JSON', 'The body must be JSON.')]) };
  }
}

/** The reason of the backend: trimmed, 10..400 characters and at most 400 bytes. @returns {{ value: string } | { issue: object }} */
function readReason(value) {
  if (typeof value !== 'string') return { issue: fieldIssue('body', 'reason', 'INVALID_TYPE', 'reason must be text.') };
  const text = value.trim();
  if ([...text].length < 10) return { issue: fieldIssue('body', 'reason', 'TOO_SMALL', 'Explain the decision in at least 10 characters.') };
  if ([...text].length > 400 || new TextEncoder().encode(text).length > 400) return { issue: fieldIssue('body', 'reason', 'TOO_BIG', 'Too long: at most 400 bytes.') };
  return { value: text };
}
const isSafeId = (value) => Number.isSafeInteger(value) && value >= 1;

/** The restriction part (scope, durationDays) of a body; `holder` is the object that has the keys. */
function readRestriction(holder, location) {
  const issues = [];
  if (!SCOPES.includes(holder.scope)) issues.push(fieldIssue('body', location ? `${location}.scope` : 'scope', 'INVALID_ENUM', 'Use POSTING or COMMENTING.'));
  const days = holder.durationDays;
  if (days !== undefined && days !== null && !(Number.isInteger(days) && days >= 1 && days <= 365)) issues.push(fieldIssue('body', location ? `${location}.durationDays` : 'durationDays', 'INVALID_VALUE', 'From 1 to 365 days.'));
  return issues;
}
const unknownKeys = (body, keys, prefix = '') => Object.keys(body).filter((key) => !keys.includes(key)).map((key) => fieldIssue('body', `${prefix}${key}`, 'UNRECOGNIZED_KEY', 'Unknown field.'));

/** @returns {{ response: Response } | { value: object }} */
function readDecision(body) {
  if (!isObject(body)) return { response: validationError([fieldIssue('body', null, 'INVALID_TYPE', 'The body must be an object.')]) };
  const issues = unknownKeys(body, ['action', 'reason', 'reportId', 'restriction']);
  if (!ACTIONS.includes(body.action)) issues.push(fieldIssue('body', 'action', 'INVALID_ENUM', 'Use KEEP, HIDE, REMOVE, WARN or RESTRICT.'));
  const reason = readReason(body.reason);
  if (reason.issue) issues.push(reason.issue);
  if (body.reportId !== undefined && !isSafeId(body.reportId)) issues.push(fieldIssue('body', 'reportId', 'INVALID_VALUE', 'reportId must be a positive whole number.'));
  if (body.restriction !== undefined) {
    if (!isObject(body.restriction)) issues.push(fieldIssue('body', 'restriction', 'INVALID_TYPE', 'restriction must be an object.'));
    else issues.push(...unknownKeys(body.restriction, ['scope', 'durationDays'], 'restriction.'), ...readRestriction(body.restriction, 'restriction'));
  }
  if ((body.action === 'RESTRICT') !== (body.restriction !== undefined)) issues.push(fieldIssue('body', 'restriction', 'INVALID_VALUE', 'RESTRICT needs a restriction; other actions take none.'));
  return issues.length > 0 ? { response: validationError(issues) } : { value: { action: body.action, reason: reason.value, reportId: body.reportId ?? null, restriction: body.restriction ?? null } };
}

/** @returns {{ response: Response } | { value: object }} */
function readReasonAndScope(body, withScope) {
  if (!isObject(body)) return { response: validationError([fieldIssue('body', null, 'INVALID_TYPE', 'The body must be an object.')]) };
  const issues = unknownKeys(body, withScope ? ['scope', 'reason', 'durationDays'] : ['reason']);
  if (withScope) issues.push(...readRestriction(body, ''));
  const reason = readReason(body.reason);
  if (reason.issue) issues.push(reason.issue);
  return issues.length > 0 ? { response: validationError(issues) } : { value: { reason: reason.value, scope: body.scope, durationDays: body.durationDays ?? null } };
}

async function faultAfterCommit() {
  const fault = takeStaffModerationFault();
  if (fault === 'lost') return HttpResponse.error();
  if (fault === 'error500') return errorResponse({ status: 500, code: 'INTERNAL_ERROR', message: 'ORA-00001: secret internal detail' });
  if (fault === 'garbage') return jsonResponse({ unexpected: true });
  if (fault === 'slow') await delay(150);
  return null;
}

function notifyAuthor(authorUserId, notice) {
  if (!notice || authorUserId !== DEMO_CUSTOMER_ID) return; // the mock keeps notifications for the demo customer only
  addNotification({ type: 'CONTENT_MODERATED', category: 'COMMUNITY', title: notice.title, body: notice.body, deepLink: notice.deepLink, createdAt: authClock.nowIso() });
}

const withId = (params, name) => {
  const id = parseId(params[name]);
  return id === null ? { response: idIssue(name) } : { id };
};

export const staffModerationHandlers = [
  http.get(apiPath('/staff/moderation/queue'), ({ request }) => {
    const gate = authenticateStaff(request, GRANTS);
    if (gate.response) return gate.response;
    const query = new URL(request.url).searchParams;
    const pagination = readPagination(query);
    const problems = [...(pagination.details ?? [])];
    for (const key of query.keys()) if (!['page', 'pageSize'].includes(key)) problems.push(fieldIssue('query', key, 'UNRECOGNIZED_KEY', 'Unknown query.'));
    if (problems.length > 0) return validationError(problems);
    return jsonResponse(queuePage(pagination));
  }),

  http.get(apiPath('/staff/moderation/revisions/:postRevisionId'), ({ request, params }) => {
    const gate = authenticateStaff(request, GRANTS);
    if (gate.response) return gate.response;
    const id = withId(params, 'postRevisionId');
    if (id.response) return id.response;
    const view = revisionView(id.id);
    return view ? jsonResponse(view) : errorResponse({ status: 404, code: 'REVISION_NOT_FOUND', message: 'Revision not found.' });
  }),

  http.get(apiPath('/staff/moderation/revisions/:postRevisionId/attachments/:attachmentId'), async ({ request, params }) => {
    const gate = authenticateStaff(request, GRANTS);
    if (gate.response) return gate.response;
    const revision = withId(params, 'postRevisionId');
    if (revision.response) return revision.response;
    const attachment = withId(params, 'attachmentId');
    if (attachment.response) return attachment.response;
    const found = attachmentFile(revision.id, attachment.id);
    if (found.error) return asResponse(found);
    const digest = await crypto.subtle.digest('SHA-256', found.file.bytes);
    const sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return new HttpResponse(found.file.bytes, {
      status: 200,
      headers: { 'Content-Type': found.file.type, 'Content-Disposition': 'attachment', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Document-SHA256': sha256 },
    });
  }),

  http.post(apiPath('/staff/moderation/revisions/:postRevisionId/actions'), async ({ request, params }) => {
    const gate = authenticateStaff(request, GRANTS);
    if (gate.response) return gate.response;
    const id = withId(params, 'postRevisionId');
    const read = await readBody(request);
    if (id.response) return id.response;
    if (read.problem) return read.problem;
    const decision = readDecision(read.body);
    if (decision.response) return decision.response;
    const done = decide({ staffUserId: gate.userId, postRevisionId: id.id, ...decision.value });
    if (done.error) return asResponse(done);
    notifyAuthor(done.authorUserId, done.notice);
    return (await faultAfterCommit()) ?? jsonResponse(done.result, { status: 201 });
  }),

  http.get(apiPath('/staff/moderation/users/:userId/restrictions'), ({ request, params }) => {
    const gate = authenticateStaff(request, GRANTS);
    if (gate.response) return gate.response;
    const id = withId(params, 'userId');
    if (id.response) return id.response;
    const answer = restrictionsOf(id.id);
    return answer.error ? asResponse(answer) : jsonResponse(answer);
  }),

  http.post(apiPath('/staff/moderation/users/:userId/restrictions'), async ({ request, params }) => {
    const gate = authenticateStaff(request, GRANTS);
    if (gate.response) return gate.response;
    const id = withId(params, 'userId');
    const read = await readBody(request);
    if (id.response) return id.response;
    if (read.problem) return read.problem;
    const grant = readReasonAndScope(read.body, true);
    if (grant.response) return grant.response;
    const done = grantRestriction({ staffUserId: gate.userId, userId: id.id, ...grant.value });
    if (done.error) return asResponse(done);
    return (await faultAfterCommit()) ?? jsonResponse(done.result, { status: 201 });
  }),

  http.post(apiPath('/staff/moderation/restrictions/:restrictionId/revoke'), async ({ request, params }) => {
    const gate = authenticateStaff(request, GRANTS);
    if (gate.response) return gate.response;
    const id = withId(params, 'restrictionId');
    const read = await readBody(request);
    if (id.response) return id.response;
    if (read.problem) return read.problem;
    const revoke = readReasonAndScope(read.body, false);
    if (revoke.response) return revoke.response;
    const done = revokeRestriction({ staffUserId: gate.userId, restrictionId: id.id, reason: revoke.value.reason });
    if (done.error) return asResponse(done);
    return (await faultAfterCommit()) ?? jsonResponse(done.result, { status: 201 });
  }),
];
