import { delay, http, HttpResponse } from 'msw';
import { authClock, findMockUserById } from '../auth/index.js';
import { DEMO_SUPPORT_OWNER_ID } from '../data/support.js';
import { apiPath, errorResponse, fieldIssue, jsonResponse, parseId, readPagination, validationError } from '../http.js';
import { addNotification } from '../notificationState.js';
import { seededCustomerName, staffAccess, staffAddMessage, staffAssignCase, staffCaseView, staffListCases, staffLocateCase, staffResolveCase, takeStaffSupportFault } from '../supportState.js';
import { authenticateStaff } from './staffGate.js';

/**
 * The Staff Support routes of the mock (Batch 21d; OpenAPI Staff Support and backend/src/modules/support, read only). EVERY route goes through the staff gate FIRST (Bearer, STAFF, the e-mailed code step, an ACTIVE SUPPORT or ADMIN
 * grant), then validates, then looks at the case, in the order of the backend:
 *
 *   GET  /staff/support/cases?scope=queue|mine|all&page&pageSize   the queue (OPEN, nobody has it) and/or MY cases (ASSIGNED to me); ADMIN sees the same list; most urgent first
 *   GET  /staff/support/cases/{id}                                 with INTERNAL notes; 404 for a case the caller may not see (ADMIN may see any)
 *   POST /staff/support/cases/{id}/assign                          200; 409 CASE_NOT_ASSIGNABLE (details.status) unless OPEN and nobody has it (checked BEFORE the visibility, as the backend does)
 *   POST /staff/support/cases/{id}/messages   { body 1..4000, visibility }   201; 404; 409 CASE_NOT_ASSIGNED_TO_YOU unless it is MY ASSIGNED case. ADMIN can read every case but works only on its own
 *   POST /staff/support/cases/{id}/resolve    { note 10..4000 }    200; the note is a CUSTOMER-visible message
 *
 * The cases are the SAME as the customer's (supportState.js); the customer handlers only ever answer the whitelist of `customerView`, so an INTERNAL note can not reach a customer. A CUSTOMER reply or a resolution adds the customer's
 * notification the way the backend's worker does later (it names the case, never repeats the text, links to /support/cases/{id}); an INTERNAL note adds none. ASUMSI: the mock does it at once (the worker's delay is not modelled), and
 * only for the demo customer, because the mock's notifications belong to the demo customer alone. The write is applied ONCE per request. No Idempotency-Key. A test can make the answer of a COMMITTED write get lost, fail with a
 * 500 or arrive unreadable (`setStaffSupportFaultForTests`).
 */
const GRANTS = ['SUPPORT', 'ADMIN'];
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const usernameOf = (userId) => findMockUserById(userId)?.username ?? seededCustomerName(userId) ?? 'nasabah';
const idIssue = () => validationError([fieldIssue('params', 'caseId', 'INVALID_ID', 'caseId must be a positive whole number.')]);
const notFound = () => errorResponse({ status: 404, code: 'CASE_NOT_FOUND', message: 'Support case not found.' });

/** The backend's cleanText: NFC, line ends as \n, no control characters, no space before a line end, at most one empty line, trimmed. */
const withoutControlCharacters = (value) => [...value].filter((char) => { const code = char.codePointAt(0); return !(code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127); }).join('');
const cleanText = (text) => withoutControlCharacters(String(text).normalize('NFC').replace(/\r\n?/g, '\n')).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

function textIssue(field, value, { min, max }) {
  if (typeof value !== 'string') return fieldIssue('body', field, 'INVALID_TYPE', `${field} must be text.`);
  const text = cleanText(value);
  const length = [...text].length;
  if (length < min) return fieldIssue('body', field, 'TOO_SMALL', `At least ${min} characters.`);
  if (length > max || new TextEncoder().encode(text).length > max) return fieldIssue('body', field, 'TOO_BIG', `At most ${max} characters.`);
  return null;
}

async function readBody(request) {
  try {
    return { body: await request.json() };
  } catch {
    return { problem: validationError([fieldIssue('body', null, 'INVALID_JSON', 'The body must be JSON.')]) };
  }
}

function strictBody(body, keys, check) {
  if (!isObject(body)) return validationError([fieldIssue('body', null, 'INVALID_TYPE', 'The body must be an object.')]);
  const problems = Object.keys(body).filter((key) => !keys.includes(key)).map((key) => fieldIssue('body', key, 'UNRECOGNIZED_KEY', 'Unknown field.'));
  problems.push(...check(body));
  return problems.length > 0 ? validationError(problems) : null;
}

/** The staff member as the backend's `staffAccess` reads them (the id and the grants NOW). */
const staffOf = (gate) => ({ userId: gate.userId, roles: gate.active, username: findMockUserById(gate.userId)?.username ?? 'staf' });

async function faultAfterCommit() {
  const fault = takeStaffSupportFault();
  if (fault === 'lost') return HttpResponse.error();
  if (fault === 'error500') return errorResponse({ status: 500, code: 'INTERNAL_ERROR', message: 'ORA-00001: secret internal detail' });
  if (fault === 'garbage') return jsonResponse({ unexpected: true });
  if (fault === 'slow') await delay(150);
  return null;
}

/** The customer's notification of a staff reply or a resolution: no text of the message, the deep link to the customer's case. */
function notifyCustomer(found, { resolved }) {
  if (found.ownerId !== DEMO_SUPPORT_OWNER_ID) return; // the mock keeps notifications for the demo customer only
  const { caseId, caseNumber } = found.record;
  addNotification({
    type: 'SUPPORT_REPLY',
    category: 'SUPPORT',
    title: resolved ? 'Kasus dukungan selesai' : 'Balasan dari tim dukungan',
    body: resolved ? `Kasus ${caseNumber} telah diselesaikan. Buka aplikasi untuk melihat detailnya.` : `Ada balasan baru untuk kasus ${caseNumber}. Buka aplikasi untuk membacanya.`,
    deepLink: `/support/cases/${caseId}`,
    createdAt: authClock.nowIso(),
  });
}

/** Lock-and-check as the backend's lockForStaff: not found 404; for `assign`, not assignable 409 BEFORE the visibility; not visible 404; for `work`, not mine-and-assigned 409. @returns {{ response: Response } | { found: object }} */
function lockForStaff(caseId, staff, need) {
  const found = staffLocateCase(caseId);
  if (!found) return { response: notFound() };
  const access = staffAccess(found.record, staff);
  if (need === 'assign' && !access.canAssign) return { response: errorResponse({ status: 409, code: 'CASE_NOT_ASSIGNABLE', message: 'Only an open case that nobody has taken can be assigned.', details: { status: found.record.status } }) };
  if (!access.canView) return { response: notFound() };
  if (need === 'work' && !access.canWork) return { response: errorResponse({ status: 409, code: 'CASE_NOT_ASSIGNED_TO_YOU', message: 'Assign the case to yourself first; only the assigned agent can reply or resolve.', details: { status: found.record.status } }) };
  return { found };
}

export const staffSupportHandlers = [
  http.get(apiPath('/staff/support/cases'), ({ request }) => {
    const gate = authenticateStaff(request, GRANTS);
    if (gate.response) return gate.response;
    const query = new URL(request.url).searchParams;
    const scope = query.has('scope') ? query.get('scope') : 'all';
    const pagination = readPagination(query);
    const problems = [...(pagination.details ?? [])];
    for (const key of query.keys()) if (!['scope', 'page', 'pageSize'].includes(key)) problems.push(fieldIssue('query', key, 'UNRECOGNIZED_KEY', 'Unknown query.'));
    if (!['queue', 'mine', 'all'].includes(scope)) problems.push(fieldIssue('query', 'scope', 'INVALID_ENUM', 'Use queue, mine or all.'));
    if (problems.length > 0) return validationError(problems);
    const staff = staffOf(gate);
    return jsonResponse(staffListCases({ staffUserId: staff.userId, scope, page: pagination.page, pageSize: pagination.pageSize }, usernameOf));
  }),

  http.get(apiPath('/staff/support/cases/:caseId'), ({ request, params }) => {
    const gate = authenticateStaff(request, GRANTS);
    if (gate.response) return gate.response;
    const caseId = parseId(params.caseId);
    if (caseId === null) return idIssue();
    const found = staffLocateCase(caseId);
    if (!found || !staffAccess(found.record, staffOf(gate)).canView) return notFound();
    return jsonResponse(staffCaseView(found, usernameOf));
  }),

  http.post(apiPath('/staff/support/cases/:caseId/assign'), async ({ request, params }) => {
    const gate = authenticateStaff(request, GRANTS);
    if (gate.response) return gate.response;
    const caseId = parseId(params.caseId);
    if (caseId === null) return idIssue();
    const staff = staffOf(gate);
    const locked = lockForStaff(caseId, staff, 'assign');
    if (locked.response) return locked.response;
    staffAssignCase(locked.found, staff);
    return (await faultAfterCommit()) ?? jsonResponse(staffCaseView(locked.found, usernameOf));
  }),

  http.post(apiPath('/staff/support/cases/:caseId/messages'), async ({ request, params }) => {
    const gate = authenticateStaff(request, GRANTS);
    if (gate.response) return gate.response;
    const caseId = parseId(params.caseId);
    const read = await readBody(request);
    const invalid = caseId === null ? idIssue() : (read.problem ?? strictBody(read.body, ['body', 'visibility'], (body) => [
      textIssue('body', body.body, { min: 1, max: 4000 }),
      ['CUSTOMER', 'INTERNAL'].includes(body.visibility) ? null : fieldIssue('body', 'visibility', 'INVALID_ENUM', 'Use CUSTOMER or INTERNAL.'),
    ].filter(Boolean)));
    if (invalid) return invalid;
    const staff = staffOf(gate);
    const locked = lockForStaff(caseId, staff, 'work');
    if (locked.response) return locked.response;
    staffAddMessage(locked.found, staff, { body: cleanText(read.body.body), visibility: read.body.visibility }, authClock.nowIso());
    if (read.body.visibility === 'CUSTOMER') notifyCustomer(locked.found, { resolved: false });
    return (await faultAfterCommit()) ?? jsonResponse(staffCaseView(locked.found, usernameOf), { status: 201 });
  }),

  http.post(apiPath('/staff/support/cases/:caseId/resolve'), async ({ request, params }) => {
    const gate = authenticateStaff(request, GRANTS);
    if (gate.response) return gate.response;
    const caseId = parseId(params.caseId);
    const read = await readBody(request);
    const invalid = caseId === null ? idIssue() : (read.problem ?? strictBody(read.body, ['note'], (body) => [textIssue('note', body.note, { min: 10, max: 4000 })].filter(Boolean)));
    if (invalid) return invalid;
    const staff = staffOf(gate);
    const locked = lockForStaff(caseId, staff, 'work');
    if (locked.response) return locked.response;
    staffResolveCase(locked.found, staff, cleanText(read.body.note), authClock.nowIso());
    notifyCustomer(locked.found, { resolved: true });
    return (await faultAfterCommit()) ?? jsonResponse(staffCaseView(locked.found, usernameOf));
  }),
];
