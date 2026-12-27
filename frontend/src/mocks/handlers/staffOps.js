import { delay, http, HttpResponse } from 'msw';
import { authClock } from '../auth/index.js';
import { OPS_ENVIRONMENT } from '../data/staffOps.js';
import { apiPath, clone, errorResponse, fieldIssue, jsonResponse, validationError } from '../http.js';
import { allServiceControlViews, commitReplay, commitServiceChange, findOutboxEvent, listDeadEvents, takeStaffOpsFault } from '../staffOpsState.js';
import { linkSwitch, readIncident, recordAudit } from '../staffConsoleState.js';
import { authenticateStaff } from './staffGate.js';

/**
 * The Staff Ops routes of the mock (Batch 21c): the other four of the five operations (GET /staff/ops/status is in staff.js). EVERY route goes through the staff gate FIRST (bearer, STAFF, the e-mailed code step, an ACTIVE grant of the route),
 * in the order of the backend (authenticate, requireStaffRole, validate; backend/src/modules/ops/*.routes.js, read only). The grants below are written out here ON PURPOSE, apart from the permission model of the app: they are what the
 * BACKEND decides, so a mistake in the app's own table is caught by a test and not copied into the mock.
 *
 *   GET  /staff/ops/service-controls               TRADING_OPS, AI_OPS, SECURITY_OPS, ADMIN
 *   PUT  /staff/ops/service-controls/{code}        the same four to pass the gate, then per service: SECURITY_OPS and ADMIN all six; TRADING_OPS ORDER_SUBMISSION, SIMULATED_TRANSFERS, MARKET_DATA; AI_OPS AI (else 403 ROLE_REQUIRED, AFTER the validation)
 *   GET  /staff/ops/outbox/dead                    TRADING_OPS, SECURITY_OPS, ADMIN
 *   POST /staff/ops/outbox/{id}/replay             TRADING_OPS, ADMIN
 *
 * A write is applied ONCE per request and never undone. The mock keeps no Idempotency-Key; each write adds an audit record (staffConsoleState.js). A test can make the answer of a write that WAS committed get lost, fail with a 500 or arrive unreadable
 * (`setStaffOpsFaultForTests`), to prove that the screen does not call that "failed" and does not send again. Not scenario-aware.
 */
const READ_CONTROLS = ['TRADING_OPS', 'AI_OPS', 'SECURITY_OPS', 'ADMIN'];
const READ_QUEUE = ['TRADING_OPS', 'SECURITY_OPS', 'ADMIN'];
const REPLAY = ['TRADING_OPS', 'ADMIN'];
const SERVICE_OWNERS = { ORDER_SUBMISSION: ['TRADING_OPS'], SIMULATED_TRANSFERS: ['TRADING_OPS'], MARKET_DATA: ['TRADING_OPS'], AI: ['AI_OPS'], COMMUNITY_POSTING: [], UPLOADS: [] };
const SERVICE_CODES = Object.keys(SERVICE_OWNERS);
export const STAFF_OPS_GRANTS = Object.freeze({ readControls: READ_CONTROLS, readQueue: READ_QUEUE, replay: REPLAY, switchers: (code) => [...SERVICE_OWNERS[code], 'SECURITY_OPS', 'ADMIN'] });

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const OFFSET_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

/** The reason as the backend reads it (boundedText min 10, max 400, trimmed, at most 400 bytes). Returns an issue or null. */
function reasonIssue(value) {
  if (typeof value !== 'string') return 'Required.';
  const text = value.trim();
  if (text.length < 10) return 'At least 10 characters.';
  if (text.length > 400 || new TextEncoder().encode(text).length > 400) return 'At most 400 characters.';
  return null;
}

async function readJson(request) {
  try {
    return { body: await request.json() };
  } catch {
    return { problem: validationError([fieldIssue('body', null, 'INVALID_JSON', 'The body must be JSON.')]) };
  }
}

/** What happens to the answer of a write that WAS committed (the one-shot fault of a test). Returns a response, or null to answer normally. */
async function faultAfterCommit() {
  const fault = takeStaffOpsFault();
  if (fault === 'lost') return HttpResponse.error();
  if (fault === 'error500') return errorResponse({ status: 500, code: 'INTERNAL_ERROR', message: 'ORA-00001: secret internal detail' });
  if (fault === 'garbage') return jsonResponse({ unexpected: true });
  if (fault === 'slow') await delay(150);
  return null;
}

export const staffOpsHandlers = [
  http.get(apiPath('/staff/ops/service-controls'), ({ request }) => {
    const gate = authenticateStaff(request, READ_CONTROLS);
    if (gate.response) return gate.response;
    return jsonResponse({ environment: OPS_ENVIRONMENT, data: allServiceControlViews() });
  }),

  http.put(apiPath('/staff/ops/service-controls/:serviceCode'), async ({ request, params }) => {
    const gate = authenticateStaff(request, READ_CONTROLS);
    if (gate.response) return gate.response;
    const code = String(params.serviceCode);
    if (!SERVICE_CODES.includes(code)) return validationError([fieldIssue('params', 'serviceCode', 'INVALID_ENUM', 'Unknown service.')]);
    const read = await readJson(request);
    if (read.problem) return read.problem;
    const { body } = read;
    const problems = [];
    if (!isObject(body)) problems.push(fieldIssue('body', null, 'INVALID_TYPE', 'The body must be an object.'));
    else {
      for (const key of Object.keys(body)) if (!['action', 'reason', 'expiresAt', 'incidentId'].includes(key)) problems.push(fieldIssue('body', key, 'UNRECOGNIZED_KEY', 'Unknown field.'));
      if (!['ENABLE', 'DISABLE'].includes(body.action)) problems.push(fieldIssue('body', 'action', 'INVALID_ENUM', 'Use ENABLE or DISABLE.'));
      const reason = reasonIssue(body.reason);
      if (reason) problems.push(fieldIssue('body', 'reason', 'INVALID_LENGTH', reason));
      if (body.expiresAt !== undefined && (typeof body.expiresAt !== 'string' || !OFFSET_DATE_TIME.test(body.expiresAt) || Number.isNaN(Date.parse(body.expiresAt)))) problems.push(fieldIssue('body', 'expiresAt', 'INVALID_DATE_TIME', 'Use a date and time with an offset.'));
    }
    if (problems.length > 0) return validationError(problems);
    if (!gate.active.some((grant) => STAFF_OPS_GRANTS.switchers(code).includes(grant))) {
      return errorResponse({ status: 403, code: 'ROLE_REQUIRED', message: `Switching ${code} needs one of these roles: ${STAFF_OPS_GRANTS.switchers(code).join(', ')}.` });
    }
    if (body.expiresAt !== undefined && body.action !== 'DISABLE') return validationError([fieldIssue('body', 'expiresAt', 'ONLY_FOR_DISABLE', 'Remove expiresAt or use DISABLE.')]);
    if (body.expiresAt !== undefined && Date.parse(body.expiresAt) <= authClock.now()) return validationError([fieldIssue('body', 'expiresAt', 'NOT_IN_FUTURE', 'Use a time after now.')]);
    const incident = body.incidentId === undefined ? null : readIncident(body.incidentId);
    if (body.incidentId !== undefined && (incident === null || incident.status === 'CLOSED' || incident.serviceCode !== code)) return validationError([fieldIssue('body', 'incidentId', 'INCIDENT_NOT_USABLE', 'Choose an open incident of this service.')]);
    const state = commitServiceChange(code, { action: body.action, reason: body.reason.trim(), expiresAt: body.expiresAt === undefined ? null : new Date(body.expiresAt).toISOString().replace(/\.\d{3}Z$/, 'Z') }); // the server keeps and answers a UTC instant
    if (incident) linkSwitch(gate.userId, incident.incidentId, code, body.action);
    recordAudit(gate.userId, 'SERVICE_CONTROL_CHANGED', 'service_control', code, { action: body.action, reason: body.reason.trim() });
    return (await faultAfterCommit()) ?? jsonResponse({ environment: OPS_ENVIRONMENT, ...state });
  }),

  http.get(apiPath('/staff/ops/outbox/dead'), ({ request }) => {
    const gate = authenticateStaff(request, READ_QUEUE);
    if (gate.response) return gate.response;
    const query = new URL(request.url).searchParams;
    const problems = [];
    for (const key of query.keys()) if (!['page', 'pageSize'].includes(key)) problems.push(fieldIssue('query', key, 'UNRECOGNIZED_KEY', 'Unknown query.'));
    const page = query.has('page') ? Number(query.get('page')) : 1;
    const pageSize = query.has('pageSize') ? Number(query.get('pageSize')) : 20;
    if (!Number.isInteger(page) || page < 1 || page > 100000) problems.push(fieldIssue('query', 'page', 'INVALID_RANGE', 'Use a whole number from 1.'));
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) problems.push(fieldIssue('query', 'pageSize', 'INVALID_RANGE', 'Use a whole number from 1 to 100.'));
    if (problems.length > 0) return validationError(problems);
    return jsonResponse(listDeadEvents({ page, pageSize }));
  }),

  http.post(apiPath('/staff/ops/outbox/:outboxEventId/replay'), async ({ request, params }) => {
    const gate = authenticateStaff(request, REPLAY);
    if (gate.response) return gate.response;
    const idText = String(params.outboxEventId);
    const problems = [];
    if (!/^[1-9]\d{0,15}$/.test(idText)) problems.push(fieldIssue('params', 'outboxEventId', 'INVALID_ID', 'Use a positive whole number.'));
    const read = await readJson(request);
    if (read.problem) return read.problem;
    const { body } = read;
    if (!isObject(body)) problems.push(fieldIssue('body', null, 'INVALID_TYPE', 'The body must be an object.'));
    else {
      for (const key of Object.keys(body)) if (key !== 'reason') problems.push(fieldIssue('body', key, 'UNRECOGNIZED_KEY', 'Unknown field.'));
      const reason = reasonIssue(body.reason);
      if (reason) problems.push(fieldIssue('body', 'reason', 'INVALID_LENGTH', reason));
    }
    if (problems.length > 0) return validationError(problems);
    const id = Number(idText);
    const found = findOutboxEvent(id);
    if (!found) return errorResponse({ status: 404, code: 'OUTBOX_EVENT_NOT_FOUND', message: 'Outbox event not found.' });
    if (found.status !== 'DEAD') return errorResponse({ status: 409, code: 'OUTBOX_EVENT_NOT_DEAD', message: `Only a DEAD event can be replayed; this one is ${found.status}.`, details: { status: found.status } });
    const replayed = commitReplay(id);
    recordAudit(gate.userId, 'OUTBOX_EVENT_REPLAYED', 'outbox_event', id, { reason: body.reason.trim() });
    return (await faultAfterCommit()) ?? jsonResponse(clone(replayed));
  }),
];
