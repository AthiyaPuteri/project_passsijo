import { INCIDENT_SEVERITIES, INCIDENT_STEPS, buildIncident, buildIncidentStep, normalizeAssistant, normalizeIncident, normalizeRevokedUser, normalizeStaffUser } from '../utils/staffConsoleContract.js';
import { buildLegalApproval, normalizeStaffLegalText } from '../utils/legalContract.js';
import { SERVICE_ACTIONS, checkReason, isOffsetDateTime, isServiceCode, normalizeChangedControl, normalizeReplayedEvent } from '../utils/staffOpsContract.js';
import { isValidId } from '../utils/identifiers.js';

/**
 * The method and path ALLOWLIST of the Staff Ops write transport (Batch 21c). The list is closed and has TEN entries (OpenAPI Staff, backend/docs/openapi.yaml, read only):
 *
 *   changeServiceControl   PUT  /staff/ops/service-controls/{serviceCode}     body { action, reason, expiresAt?, incidentId? }   200 ServiceControl     (400, 401, 403)
 *   replayOutboxEvent      POST /staff/ops/outbox/{outboxEventId}/replay      body { reason }                       200 OutboxEvent (RETRY) (400, 401, 403, 404 OUTBOX_EVENT_NOT_FOUND, 409 OUTBOX_EVENT_NOT_DEAD)
 *   revokeRole             POST /staff/users/{userId}/roles/{userRoleId}/revoke   body { reason }                   200 StaffUserView      (400, 401, 403, 404)
 *   setUserStatus          PUT  /staff/users/{userId}/status                  body { status, reason }               200 StaffUserView      (400, 401, 403, 404, 409 STATUS_UNCHANGED or USER_CLOSED)
 *   endSessions            POST /staff/users/{userId}/sessions/revoke         body { reason }                       200 { userId, sessionsEnded } (400, 401, 403, 404)
 *   openIncident           POST /staff/ops/incidents                          body { severity, serviceCode, summary }   201 Incident       (400, 401, 403)
 *   addIncidentStep        POST /staff/ops/incidents/{incidentId}/events      body { eventType, detail }            200 Incident           (400, 401, 403, 404, 409 INCIDENT_CLOSED)
 *   switchAssistant        PUT  /staff/ai/capabilities/EDUCATION              body { action, reason }               200 AiCapability       (400, 401, 403)
 *   approveAssistant       POST /staff/ai/capabilities/EDUCATION/approval     body { reason }                       200 AiCapability       (400, 401, 403, 409 EVALUATION_NOT_PASSED)
 *   approveLegalText       POST /staff/legal/approval                         body { textSha256, reason }           201 StaffLegalText     (400, 401, 403, 409 LEGAL_TEXT_NOT_WAITING)
 *
 * NO Idempotency-Key: the contract has none for any of them, and none is invented. A write is sent ONCE and never replayed. `rejectionStatuses` are the statuses the contract documents for the operation: ONLY those are
 * read as "the server refused, nothing was done". Any other status (a 5xx, a 429, a 404 on a PUT) is an answer the contract does not promise, so the outcome is UNCERTAIN, never "failed".
 * `parse(answer, input)` checks that the answer is about what was asked; it throws a TypeError when it is not (the transport turns that into an INVALID_RESPONSE with an uncertain outcome).
 * A new operation or a wider body is a new, reviewed line and a test. Nothing of the customer write policies is widened or reachable here. No React, no store, no network.
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const SERVICE_PATH = /^\/staff\/ops\/service-controls\/([A-Z_]{1,40})$/;
const REPLAY_PATH = /^\/staff\/ops\/outbox\/([1-9]\d{0,15})\/replay$/;

/** The body of a PUT: exactly action and reason, the incident it belongs to when there is one, and expiresAt only for DISABLE (the reason as the server reads it: already trimmed). */
export function isServiceChangeBody(body) {
  if (!isObject(body)) return false;
  const keys = Object.keys(body);
  if (keys.some((key) => !['action', 'reason', 'expiresAt', 'incidentId'].includes(key))) return false;
  if (!SERVICE_ACTIONS.includes(body.action)) return false;
  const reason = checkReason(body.reason);
  if (!reason.ok || reason.value !== body.reason) return false;
  if (Object.hasOwn(body, 'expiresAt') && (body.action !== 'DISABLE' || !isOffsetDateTime(body.expiresAt))) return false;
  return !Object.hasOwn(body, 'incidentId') || isValidId(body.incidentId);
}

export function isReasonBody(body) {
  if (!isObject(body) || Object.keys(body).length !== 1) return false;
  const reason = checkReason(body.reason);
  return reason.ok && reason.value === body.reason;
}

/** A body that is exactly what its form builds: the same keys, already trimmed. */
const sameAsBuilt = (body, build) => {
  if (!isObject(body)) return false;
  const built = build(body);
  return built.ok && Object.keys(body).length === Object.keys(built.body).length && Object.entries(built.body).every(([key, value]) => body[key] === value);
};
const isIncidentBody = (body) => sameAsBuilt(body, buildIncident) && INCIDENT_SEVERITIES.includes(body.severity) && isServiceCode(body.serviceCode);
const isStepBody = (body) => sameAsBuilt(body, buildIncidentStep) && INCIDENT_STEPS.includes(body.eventType);
const isAssistantBody = (body) => isObject(body) && Object.keys(body).length === 2 && SERVICE_ACTIONS.includes(body.action) && isReasonBody({ reason: body.reason });
const isStatusBody = (body) => isObject(body) && Object.keys(body).length === 2 && ['SUSPENDED', 'ACTIVE'].includes(body.status) && isReasonBody({ reason: body.reason });
const REFUSED = Object.freeze([400, 401, 403]);

export const STAFF_OPS_WRITE_OPERATIONS = Object.freeze([
  Object.freeze({
    name: 'changeServiceControl',
    method: 'PUT',
    pattern: SERVICE_PATH,
    readParam: (match) => match[1],
    validParam: isServiceCode,
    validBody: isServiceChangeBody,
    statuses: Object.freeze([200]),
    rejectionStatuses: Object.freeze([400, 401, 403]),
    parse: (answer, { param, body }) => {
      if (!isObject(answer?.data)) throw new TypeError('The answer is not a ServiceControl.');
      const control = normalizeChangedControl(answer.data, param);
      const change = control.lastChange;
      if (change === null || change.action !== body.action || change.reason !== body.reason) throw new TypeError('The answer is not the change that was asked for.');
      if (body.action === 'ENABLE' && control.enabled !== true) throw new TypeError('A service that was switched on is on.');
      if (body.action === 'DISABLE' && control.enabled !== false) throw new TypeError('A service that was switched off is off.');
      return control;
    },
  }),
  Object.freeze({
    name: 'replayOutboxEvent',
    method: 'POST',
    pattern: REPLAY_PATH,
    readParam: (match) => Number(match[1]),
    validParam: (value) => isValidId(value),
    validBody: isReasonBody,
    statuses: Object.freeze([200]),
    rejectionStatuses: Object.freeze([400, 401, 403, 404, 409]),
    parse: (answer, { param }) => {
      if (!isObject(answer?.data)) throw new TypeError('The answer is not an OutboxEvent.');
      const event = normalizeReplayedEvent(answer.data, param);
      if (event.status !== 'RETRY') throw new TypeError('A replayed event is RETRY.');
      return event;
    },
  }),
  Object.freeze({
    name: 'revokeRole',
    method: 'POST',
    pattern: /^\/staff\/users\/([1-9]\d{0,15})\/roles\/([1-9]\d{0,15})\/revoke$/,
    readParam: (match) => ({ userId: Number(match[1]), userRoleId: Number(match[2]) }),
    validParam: ({ userId, userRoleId }) => isValidId(userId) && isValidId(userRoleId),
    validBody: isReasonBody,
    statuses: Object.freeze([200]),
    rejectionStatuses: Object.freeze([...REFUSED, 404]),
    parse: (answer, { param }) => normalizeRevokedUser(answer?.data, param),
  }),
  Object.freeze({
    name: 'setUserStatus',
    method: 'PUT',
    pattern: /^\/staff\/users\/([1-9]\d{0,15})\/status$/,
    readParam: (match) => Number(match[1]),
    validParam: isValidId,
    validBody: isStatusBody,
    statuses: Object.freeze([200]),
    rejectionStatuses: Object.freeze([...REFUSED, 404, 409]),
    parse: (answer, { param, body }) => {
      const user = normalizeStaffUser(answer?.data);
      if (user.userId !== param || user.status !== body.status) throw new TypeError('The answer is not the user with this status.');
      return user;
    },
  }),
  Object.freeze({
    name: 'endSessions',
    method: 'POST',
    pattern: /^\/staff\/users\/([1-9]\d{0,15})\/sessions\/revoke$/,
    readParam: (match) => Number(match[1]),
    validParam: isValidId,
    validBody: isReasonBody,
    statuses: Object.freeze([200]),
    rejectionStatuses: Object.freeze([...REFUSED, 404]),
    parse: (answer, { param }) => {
      if (answer?.data?.userId !== param || !Number.isSafeInteger(answer.data.sessionsEnded)) throw new TypeError('The answer is not about the sessions of this user.');
      return { userId: param, sessionsEnded: answer.data.sessionsEnded };
    },
  }),
  Object.freeze({
    name: 'openIncident',
    method: 'POST',
    pattern: /^\/staff\/ops\/incidents$/,
    readParam: () => null,
    validParam: () => true,
    validBody: isIncidentBody,
    statuses: Object.freeze([201]),
    rejectionStatuses: REFUSED,
    parse: (answer) => normalizeIncident(answer?.data),
  }),
  Object.freeze({
    name: 'addIncidentStep',
    method: 'POST',
    pattern: /^\/staff\/ops\/incidents\/([1-9]\d{0,15})\/events$/,
    readParam: (match) => Number(match[1]),
    validParam: isValidId,
    validBody: isStepBody,
    statuses: Object.freeze([200]),
    rejectionStatuses: Object.freeze([...REFUSED, 404, 409]),
    parse: (answer, { param, body }) => {
      const incident = normalizeIncident(answer?.data);
      if (incident.incidentId !== param || !incident.events.some((event) => event.eventType === body.eventType)) throw new TypeError('The answer is not the incident with this step.');
      return incident;
    },
  }),
  Object.freeze({
    name: 'switchAssistant',
    method: 'PUT',
    pattern: /^\/staff\/ai\/capabilities\/EDUCATION$/,
    readParam: () => null,
    validParam: () => true,
    validBody: isAssistantBody,
    statuses: Object.freeze([200]),
    rejectionStatuses: REFUSED,
    parse: (answer, { body }) => {
      const assistant = normalizeAssistant(answer?.data);
      if (assistant.enabled !== (body.action === 'ENABLE')) throw new TypeError('The assistant is not as it was asked to be.');
      return assistant;
    },
  }),
  Object.freeze({
    name: 'approveAssistant',
    method: 'POST',
    pattern: /^\/staff\/ai\/capabilities\/EDUCATION\/approval$/,
    readParam: () => null,
    validParam: () => true,
    validBody: isReasonBody,
    statuses: Object.freeze([200]),
    rejectionStatuses: Object.freeze([...REFUSED, 409]),
    parse: (answer) => {
      const assistant = normalizeAssistant(answer?.data);
      if (!assistant.modelApproved) throw new TypeError('The model is not approved.');
      return assistant;
    },
  }),
  Object.freeze({
    name: 'approveLegalText',
    method: 'POST',
    pattern: /^\/staff\/legal\/approval$/,
    readParam: () => null,
    validParam: () => true,
    validBody: (body) => sameAsBuilt(body, buildLegalApproval),
    statuses: Object.freeze([201]),
    rejectionStatuses: Object.freeze([...REFUSED, 409]),
    parse: (answer) => {
      const legal = normalizeStaffLegalText(answer?.data);
      if (legal.published === null || legal.waiting !== null) throw new TypeError('The text is not published.');
      return legal;
    },
  }),
]);

/** @returns {{ operation: typeof STAFF_OPS_WRITE_OPERATIONS[number], param: string | number | object | null } | null} */
export function matchStaffOpsOperation(method, path) {
  if (typeof method !== 'string' || typeof path !== 'string' || path.length > 120) return null;
  for (const operation of STAFF_OPS_WRITE_OPERATIONS) {
    if (operation.method !== method) continue;
    const match = operation.pattern.exec(path);
    if (match === null) continue;
    const param = operation.readParam(match);
    if (operation.validParam(param)) return { operation, param };
  }
  return null;
}
