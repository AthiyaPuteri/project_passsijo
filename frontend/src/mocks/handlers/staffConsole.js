import { http } from 'msw';
import { buildIncident, buildIncidentStep, buildReason, INCIDENT_SEVERITIES, INCIDENT_STEPS } from '../../utils/staffConsoleContract.js';
import { SERVICE_CODES } from '../../utils/staffOpsContract.js';
import { findMockUserById, findMockUserByUsername } from '../auth/index.js';
import { apiPath, errorResponse, fieldIssue, jsonResponse, validationError } from '../http.js';
import { changeAssistant, commitIncident, commitRevoke, commitStep, commitUserStatus, endUserSessions, listAudit, listIncidents, listRoleGrants, readAssistant, readIncident, recordAudit, staffUserView } from '../staffConsoleState.js';
import { authenticateStaff } from './staffGate.js';

/**
 * The newer staff tools of the mock: the audit log, the role grants, the user accounts, the incidents and the learning assistant. Every route goes through the staff gate first. The grants are written out here ON PURPOSE, apart from the permission model
 * of the app (they are what the BACKEND decides: auditLog.routes.js, staffUsers.routes.js, incidents.routes.js, education.routes.js, read only). A write is applied once and adds an audit record. Not scenario-aware.
 */
const AUDIT = ['COMPLIANCE', 'SECURITY_OPS', 'ADMIN'];
const USERS = ['SECURITY_OPS', 'ADMIN'];
const INCIDENTS = ['TRADING_OPS', 'AI_OPS', 'SECURITY_OPS', 'ADMIN'];
const ASSISTANT = ['AI_OPS', 'ADMIN'];

const refused = (status, code) => errorResponse({ status, code, message: code });
const invalid = (field) => validationError([fieldIssue('body', field, 'INVALID_VALUE', `Check ${field}.`)]);

/** Who may be changed by whom (staffUsers.service.js lockTarget): the refusal, or null. */
function refuseTarget(userId, gate) {
  const target = findMockUserById(userId);
  if (!target) return refused(404, 'USER_NOT_FOUND');
  if (userId === gate.userId) return refused(403, 'SELF_CHANGE_NOT_ALLOWED');
  if (target.role === 'SYSTEM') return refused(403, 'SYSTEM_USER');
  return target.role === 'STAFF' && !gate.active.includes('ADMIN') ? refused(403, 'ROLE_REQUIRED') : null;
}

/** The gate, then the body checked by the form's own rule; `extra` names a field that rule does not know (another one is refused). Calls `handle(body, gate, params)`. */
const write = (grants, build, handle, extra = null) => async ({ request, params }) => {
  const gate = authenticateStaff(request, grants);
  if (gate.response) return gate.response;
  const { [extra]: direction, ...body } = (await request.json().catch(() => null)) ?? {};
  const built = build(body);
  if (!built.ok) return invalid(Object.keys(built.problems)[0]);
  if (Object.keys(body).some((key) => !Object.hasOwn(built.body, key))) return invalid('body');
  return handle({ ...built.body, ...(extra === null ? {} : { [extra]: direction }) }, gate, params);
};
const read = (grants, answer) => ({ request, params }) => {
  const gate = authenticateStaff(request, grants);
  if (gate.response) return gate.response;
  const query = Object.fromEntries(new URL(request.url).searchParams);
  return answer({ ...query, page: Number(query.page ?? 1), pageSize: Number(query.pageSize ?? 20) }, params);
};

export const staffConsoleHandlers = [
  http.get(apiPath('/staff/audit-events'), read(AUDIT, (query) => jsonResponse(listAudit(query)))),
  http.get(apiPath('/staff/role-grants'), read(USERS, (query) => jsonResponse(listRoleGrants(query)))),
  http.post(apiPath('/staff/users/:userId/roles/:userRoleId/revoke'), write(USERS, buildReason, ({ reason }, gate, params) => {
    const userId = Number(params.userId);
    const refusal = refuseTarget(userId, gate);
    if (refusal) return refusal;
    const revoked = commitRevoke(userId, Number(params.userRoleId));
    if (!revoked) return refused(404, 'ROLE_GRANT_NOT_FOUND');
    recordAudit(gate.userId, 'STAFF_ROLE_REVOKED', 'app_user', userId, { role: revoked.grant.code, reason });
    return jsonResponse(revoked.view);
  })),
  http.get(apiPath('/staff/users'), read(USERS, ({ username }) => {
    const user = findMockUserByUsername(username);
    return user ? jsonResponse(staffUserView(user)) : refused(404, 'USER_NOT_FOUND');
  })),
  http.put(apiPath('/staff/users/:userId/status'), write(USERS, buildReason, ({ status, reason }, gate, params) => {
    const userId = Number(params.userId);
    if (!['SUSPENDED', 'ACTIVE'].includes(status)) return invalid('status');
    const refusal = refuseTarget(userId, gate);
    if (refusal) return refusal;
    const before = findMockUserById(userId).status;
    if (before === status) return refused(409, 'STATUS_UNCHANGED');
    recordAudit(gate.userId, status === 'SUSPENDED' ? 'USER_SUSPENDED' : 'USER_REINSTATED', 'app_user', userId, { statusBefore: before, statusAfter: status, reason });
    return jsonResponse(commitUserStatus(userId, status));
  }, 'status')),
  http.post(apiPath('/staff/users/:userId/sessions/revoke'), write(USERS, buildReason, ({ reason }, gate, params) => {
    const userId = Number(params.userId);
    const refusal = refuseTarget(userId, gate);
    if (refusal) return refusal;
    const sessionsEnded = endUserSessions(userId, 'ADMIN_REVOKED');
    recordAudit(gate.userId, 'USER_SESSIONS_REVOKED', 'app_user', userId, { reason, sessionsEnded });
    return jsonResponse({ userId, sessionsEnded });
  })),

  http.get(apiPath('/staff/ops/incidents'), read(INCIDENTS, ({ openOnly }) => jsonResponse({ environment: 'staging', data: listIncidents(openOnly === 'true') }))),
  http.post(apiPath('/staff/ops/incidents'), write(INCIDENTS, buildIncident, (body, gate) => {
    if (!INCIDENT_SEVERITIES.includes(body.severity)) return invalid('severity');
    if (!SERVICE_CODES.includes(body.serviceCode)) return invalid('serviceCode');
    const incident = commitIncident(gate.userId, body);
    recordAudit(gate.userId, 'INCIDENT_OPENED', 'incident', incident.incidentId, { severity: body.severity, serviceCode: body.serviceCode });
    return jsonResponse(incident, { status: 201 });
  })),
  http.get(apiPath('/staff/ops/incidents/:incidentId'), read(INCIDENTS, (_, params) => {
    const incident = readIncident(Number(params.incidentId));
    return incident ? jsonResponse(incident) : refused(404, 'INCIDENT_NOT_FOUND');
  })),
  http.post(apiPath('/staff/ops/incidents/:incidentId/events'), write(INCIDENTS, buildIncidentStep, (body, gate, params) => {
    if (!INCIDENT_STEPS.includes(body.eventType)) return invalid('eventType');
    const before = readIncident(Number(params.incidentId));
    if (!before) return refused(404, 'INCIDENT_NOT_FOUND');
    if (before.status === 'CLOSED') return refused(409, 'INCIDENT_CLOSED');
    const incident = commitStep(gate.userId, before.incidentId, body);
    recordAudit(gate.userId, 'INCIDENT_STEP', 'incident', incident.incidentId, { eventType: body.eventType, statusBefore: before.status, statusAfter: incident.status });
    return jsonResponse(incident);
  })),

  http.get(apiPath('/staff/ai/capabilities'), read(ASSISTANT, () => jsonResponse({ data: [readAssistant()] }))),
  http.put(apiPath('/staff/ai/capabilities/EDUCATION'), write(ASSISTANT, buildReason, ({ action, reason }, gate) => {
    if (!['ENABLE', 'DISABLE'].includes(action)) return invalid('action');
    recordAudit(gate.userId, 'AI_CAPABILITY_CHANGED', 'ai_capability', 'EDUCATION', { action, reason });
    return jsonResponse(changeAssistant({ enabled: action === 'ENABLE' }));
  }, 'action')),
  http.post(apiPath('/staff/ai/capabilities/EDUCATION/approval'), write(ASSISTANT, buildReason, ({ reason }, gate) => {
    recordAudit(gate.userId, 'AI_MODEL_APPROVED', 'ai_capability', 'EDUCATION', { model: readAssistant().model, reason });
    return jsonResponse(changeAssistant({ modelApproved: true }));
  })),
];
