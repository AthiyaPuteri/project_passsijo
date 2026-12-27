import { isValidId } from './identifiers.js';
import { SERVICE_ACTIONS, SERVICE_CODES, checkReason, isInstant, normalizePage } from './staffOpsContract.js';

/**
 * The contract of the four newer staff tools (backend/docs/openapi.yaml, Staff): the audit log, who holds which role, incidents, and the switch of the learning assistant. Pure and strict like staffOpsContract.js: an answer that is not what
 * the contract promises is refused as a whole. A code of a later contract (an audit action, a role) is kept as text and never guessed.
 *
 *   GET  /staff/audit-events                              -> { data: AuditEvent[], page, pageSize, total }, newest first
 *   GET  /staff/role-grants                               -> { data: RoleGrant[], page, pageSize, total }
 *   GET  /staff/users?username=                           -> StaffUserView (the exact name; a customer's comes back masked)
 *   PUT  /staff/users/{userId}/status                     body { status, reason } -> StaffUserView
 *   POST /staff/users/{userId}/sessions/revoke            body { reason } -> { userId, sessionsEnded }
 *   POST /staff/users/{userId}/roles/{userRoleId}/revoke  body { reason } -> StaffUserView
 *   GET  /staff/ops/incidents                             -> { data: Incident[] }, at most 100
 *   GET  /staff/ops/incidents/{incidentId}                -> Incident with its steps and switches
 *   POST /staff/ops/incidents                             body { severity, serviceCode, summary } -> Incident
 *   POST /staff/ops/incidents/{incidentId}/events         body { eventType, detail } -> Incident
 *   GET  /staff/ai/capabilities, PUT .../EDUCATION, POST .../EDUCATION/approval  -> AiCapability
 */
export const INCIDENT_SEVERITIES = Object.freeze(['SEV1', 'SEV2', 'SEV3', 'SEV4']);
export const INCIDENT_STEPS = Object.freeze(['ACKNOWLEDGED', 'MITIGATION_STARTED', 'MITIGATED', 'RECOVERED', 'CLOSED', 'NOTE']);
const INCIDENT_STATUSES = Object.freeze(['OPEN', 'MITIGATED', 'RESOLVED', 'CLOSED']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = (message) => {
  throw new TypeError(`Invalid staff data: ${message}`);
};
const text = (value, name, max = 4000) => (typeof value === 'string' && value.length <= max ? value : fail(name));
const optional = (value, read, name) => (value === null || value === undefined ? null : read(value, name));
const instant = (value, name) => (isInstant(value) ? value : fail(name));
const id = (value, name) => (isValidId(value) ? value : fail(name));
const oneOf = (list) => (value, name) => (list.includes(value) ? value : fail(name));

function normalizeAuditEvent(item) {
  if (!isObject(item)) fail('an audit event must be an object');
  return {
    auditEventId: id(item.auditEventId, 'auditEventId'),
    occurredAt: instant(item.occurredAt, 'occurredAt'),
    actor: optional(item.actor, (actor) => ({ userId: id(actor.userId, 'actor.userId'), username: text(actor.username, 'actor.username', 100) })),
    action: text(item.action, 'action', 80),
    resourceType: text(item.resourceType, 'resourceType', 80),
    resourceKey: text(item.resourceKey, 'resourceKey', 200),
    details: Object.entries(isObject(item.metadata) ? item.metadata : {}).map(([key, value]) => [key, typeof value === 'string' ? value : JSON.stringify(value)]),
  };
}
export const normalizeAuditEvents = (body) => normalizePage(body, normalizeAuditEvent, 'auditEventId');

function normalizeRoleGrant(item) {
  if (!isObject(item) || !isObject(item.user)) fail('a role grant must be an object with its user');
  return {
    userRoleId: id(item.userRoleId, 'userRoleId'),
    code: text(item.code, 'code', 64),
    user: { userId: id(item.user.userId, 'user.userId'), username: text(item.user.username, 'user.username', 100) },
    validFrom: instant(item.validFrom, 'validFrom'),
    expiresAt: optional(item.expiresAt, instant, 'expiresAt'),
    grantReason: optional(item.grantReason, text, 'grantReason'),
  };
}
export const normalizeRoleGrants = (body) => normalizePage(body, normalizeRoleGrant, 'userRoleId');

export function normalizeStaffUser(item) {
  if (!isObject(item) || !Array.isArray(item.staffRoles) || !Number.isSafeInteger(item.activeSessions) || item.activeSessions < 0) fail('a user must be an object with its roles and sessions');
  return {
    userId: id(item.userId, 'userId'),
    username: text(item.username, 'username', 100),
    role: oneOf(['CUSTOMER', 'STAFF', 'SYSTEM'])(item.role, 'role'),
    status: oneOf(['ACTIVE', 'SUSPENDED', 'CLOSED'])(item.status, 'status'),
    activeSessions: item.activeSessions,
    roleCodes: item.staffRoles.map((grant) => text(grant?.code, 'code', 64)),
  };
}

/** The answer of a revoke: the user that was asked for, who no longer holds the grant. */
export function normalizeRevokedUser(body, { userId, userRoleId }) {
  if (!isObject(body) || body.userId !== userId || !Array.isArray(body.staffRoles)) fail('the answer is about another user');
  if (body.staffRoles.some((grant) => grant?.userRoleId === userRoleId)) fail('the grant is still there');
  return { userId, userRoleId };
}

export function normalizeIncident(item) {
  if (!isObject(item)) fail('an incident must be an object');
  return {
    incidentId: id(item.incidentId, 'incidentId'),
    incidentNumber: text(item.incidentNumber, 'incidentNumber', 60),
    severity: oneOf(INCIDENT_SEVERITIES)(item.severity, 'severity'),
    summary: text(item.summary, 'summary'),
    serviceCode: oneOf(SERVICE_CODES)(item.serviceCode, 'serviceCode'),
    detectedAt: instant(item.detectedAt, 'detectedAt'),
    status: oneOf(INCIDENT_STATUSES)(item.status, 'status'),
    events: (item.events ?? []).map((event) => ({
      id: id(event.incidentEventId, 'incidentEventId'),
      eventType: oneOf(['DETECTED', ...INCIDENT_STEPS])(event.eventType, 'eventType'),
      occurredAt: instant(event.occurredAt, 'occurredAt'),
      detail: optional(event.detail, text, 'detail'),
    })),
    switches: (item.switches ?? []).map((change) => ({
      id: id(change.serviceControlEventId, 'serviceControlEventId'),
      serviceCode: oneOf(SERVICE_CODES)(change.serviceCode, 'serviceCode'),
      action: oneOf(SERVICE_ACTIONS)(change.action, 'action'),
      effectiveAt: instant(change.effectiveAt, 'effectiveAt'),
    })),
  };
}
export function normalizeIncidents(body) {
  if (!isObject(body) || !Array.isArray(body.data) || body.data.length > 100) fail('the answer must have a data list');
  return body.data.map(normalizeIncident);
}

export function normalizeAssistant(item) {
  if (!isObject(item) || item.code !== 'EDUCATION' || typeof item.enabled !== 'boolean' || typeof item.modelApproved !== 'boolean') fail('the learning assistant');
  return { enabled: item.enabled, modelApproved: item.modelApproved, model: text(item.model, 'model', 200), promptVersion: text(item.promptVersion, 'promptVersion', 200) };
}
export function normalizeAssistants(body) {
  if (!isObject(body) || !Array.isArray(body.data) || body.data.length !== 1) fail('the answer must hold exactly the learning assistant');
  return normalizeAssistant(body.data[0]);
}

const built = (body, problems) => (Object.keys(problems).length > 0 ? { ok: false, problems } : { ok: true, body });

/** The forms of the staff tools as the server accepts them, or the problems by field. */
export function buildReason({ reason }, language = 'id') {
  const checked = checkReason(reason, language);
  return built({ reason: checked.value }, checked.ok ? {} : { reason: checked.problem });
}
export function buildIncident({ severity, serviceCode, summary }, language = 'id') {
  const checked = checkReason(summary, language, { label: 'label.summary' });
  return built({ severity, serviceCode, summary: checked.value }, checked.ok ? {} : { summary: checked.problem });
}
export function buildIncidentStep({ eventType, detail }, language = 'id') {
  const checked = checkReason(detail, language, { label: 'label.detail', min: 3, max: 1000 });
  return built({ eventType, detail: checked.value }, checked.ok ? {} : { detail: checked.problem });
}

/** The first and the last moment of a day in Jakarta (the value of a date input), as the UTC instants the audit log takes. */
export const dayStart = (day) => new Date(`${day}T00:00:00+07:00`).toISOString();
export const dayEnd = (day) => new Date(`${day}T23:59:59.999+07:00`).toISOString();
