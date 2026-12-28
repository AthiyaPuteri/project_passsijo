import { maskUsername } from '../utils/credentialMask.js';
import { authClock, findMockUserById, listSessions, revokeSession, revokeStaffGrant, setMockUserStatus, STAFF_FIXTURES, staffGrantsOf } from './auth/index.js';

/**
 * The state of the newer staff tools of the mock: the audit log, who holds which role, the incidents and the learning assistant, in memory, ONE shared state. handlers/staffConsole.js decides WHO may act; nothing here knows a grant.
 *
 * ASUMSI (not in the contract, docs/mock-assumptions.md): the seeded audit records and incidents are made up; only the writes of Staff Operations add a record (support, moderation and research do not); a role id is the user id and the
 * place of the role; every grant started on 1 December 2026; the newest evaluation of the assistant's model has passed.
 */
const MINUTE = 60 * 1000;
const ROLE_ORDER = ['ADMIN', 'AI_OPS', 'COMPLIANCE', 'MODERATOR', 'RESEARCH_PUBLISHER', 'SECURITY_OPS', 'SUPPORT', 'TRADING_OPS'];
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

let incidents = null;
let audit = null;
let assistant = null;
let nextId = 0;
let legalTextApproved = false;

/** [minutes ago, user id or null for the system, action, resource type, resource key, metadata], newest first. */
const AUDIT_SEED = [
  [120, 906, 'SERVICE_CONTROL_CHANGED', 'service_control', 'COMMUNITY_POSTING', { action: 'DISABLE', reason: 'Gelombang spam sedang dibersihkan oleh tim moderasi.' }],
  [125, 906, 'INCIDENT_OPENED', 'incident', '41', { severity: 'SEV3', serviceCode: 'COMMUNITY_POSTING' }],
  [180, 905, 'SERVICE_CONTROL_CHANGED', 'service_control', 'AI', { action: 'ENABLE', reason: 'Pemeriksaan model selesai, layanan dinyalakan kembali.' }],
  [240, 901, 'MODERATION_DECISION', 'post_revision', '301', { decision: 'HIDE', reasonCode: 'SPAM' }],
  [300, 3, 'SUPPORT_CASE_ASSIGNED', 'support_case', '5', {}],
  [420, 3, 'PERSONAL_DATA_REVEALED', 'app_user', '1', { field: 'username', page: 'support' }],
  [1500, 902, 'RESEARCH_VERSION_PUBLISHED', 'research_document', '12', { versionNo: 2 }],
  [1600, 904, 'OUTBOX_EVENT_REPLAYED', 'outbox_event', '498', { reason: 'Layanan email pulih, aman dikirim ulang.' }],
  [2900, 904, 'INCIDENT_STEP', 'incident', '40', { eventType: 'CLOSED', statusBefore: 'RESOLVED', statusAfter: 'CLOSED' }],
  [3000, 907, 'USER_SUSPENDED', 'app_user', '7', { statusBefore: 'ACTIVE', statusAfter: 'SUSPENDED', reason: 'Laporan pengambilalihan akun, menunggu verifikasi.' }],
  [4400, null, 'ORPHAN_FILES_REMOVED', 'file_object', 'batch', { removed: 4 }],
  [4500, null, 'ACCOUNT_LOCKED', 'app_user', '7', { failedAttempts: 5 }],
];

function ensure() {
  if (audit !== null) return;
  const now = authClock.now();
  const ago = (minutes) => iso(now - minutes * MINUTE);
  const step = (incidentEventId, minutes, eventType, actorUserId, detail) => ({ incidentEventId, eventType, actorUserId, actorType: 'HUMAN', occurredAt: ago(minutes), detail });
  audit = AUDIT_SEED.map(([minutes, actorUserId, action, resourceType, resourceKey, metadata], index) => ({ auditEventId: 9000 - index, occurredAt: ago(minutes), actorUserId, action, resourceType, resourceKey, correlationId: `mock-${index}`, metadata }));
  incidents = [
    {
      incidentId: 41, incidentNumber: 'INC-DEMO-0041', severity: 'SEV3', summary: 'Banyak postingan spam masuk dalam waktu singkat', serviceCode: 'COMMUNITY_POSTING', detectedAt: ago(125), ownerUserId: 906, status: 'OPEN',
      events: [step(1, 125, 'DETECTED', 906, 'SEV3 opened for COMMUNITY_POSTING'), step(2, 122, 'ACKNOWLEDGED', 906, 'Tim moderasi memeriksa akun pengirim')],
      switches: [{ serviceControlEventId: 71, serviceCode: 'COMMUNITY_POSTING', action: 'DISABLE', effectiveAt: ago(120), actorUserId: 906 }],
    },
    {
      incidentId: 40, incidentNumber: 'INC-DEMO-0040', severity: 'SEV2', summary: 'Harga simulasi berhenti diperbarui', serviceCode: 'MARKET_DATA', detectedAt: ago(3000), ownerUserId: 904, status: 'CLOSED',
      events: [step(3, 3000, 'DETECTED', 904, 'SEV2 opened for MARKET_DATA'), step(4, 2950, 'RECOVERED', 904, 'Pembaruan harga berjalan lagi'), step(5, 2900, 'CLOSED', 904, 'Tidak ada gangguan lanjutan')],
      switches: [],
    },
  ];
  assistant = { code: 'EDUCATION', enabled: true, modelApproved: false, model: 'gemini-helium', promptVersion: 'demo-1' };
  nextId = 9001;
}

export function resetStaffConsoleMock() {
  audit = null;
  legalTextApproved = false;
}

/** The terms: one text waits until an ADMIN approves it (handlers/legal.js). */
export const isLegalTextWaiting = () => !legalTextApproved;
export function setLegalTextApproved() {
  legalTextApproved = true;
}

export function recordAudit(actorUserId, action, resourceType, resourceKey, metadata) {
  ensure();
  audit.unshift({ auditEventId: nextId++, occurredAt: authClock.nowIso(), actorUserId, action, resourceType, resourceKey: String(resourceKey), correlationId: `mock-${nextId}`, metadata });
}

const pageOf = (rows, { page, pageSize }) => ({ data: rows.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: rows.length });

export function listAudit({ action, from, to, ...page }) {
  ensure();
  const rows = audit.filter((event) => (!action || event.action === action) && (!from || Date.parse(event.occurredAt) >= Date.parse(from)) && (!to || Date.parse(event.occurredAt) <= Date.parse(to)));
  const found = pageOf(rows, page);
  return { ...found, data: found.data.map(({ actorUserId, ...event }) => ({ ...event, actor: actorUserId === null ? null : { userId: actorUserId, username: findMockUserById(actorUserId)?.username ?? 'staf' } })) };
}

/** Every role in force, by role then user name: the mock's own staff and sinta_ops. */
function roleGrants() {
  return [findMockUserById(3), ...STAFF_FIXTURES]
    .flatMap((user) => staffGrantsOf(user).filter(({ code, expiresAt }) => ROLE_ORDER.includes(code) && (expiresAt === null || Date.parse(expiresAt) > authClock.now())).map(({ code, expiresAt }) => ({
      userRoleId: user.userId * 10 + ROLE_ORDER.indexOf(code),
      code,
      user: { userId: user.userId, username: user.username, status: user.status },
      validFrom: '2026-12-01T01:00:00Z',
      expiresAt,
      grantReason: 'Akun staf untuk demo',
      grantedBy: null,
    })))
    .sort((a, b) => ROLE_ORDER.indexOf(a.code) - ROLE_ORDER.indexOf(b.code) || a.user.username.localeCompare(b.user.username));
}
export const listRoleGrants = (page) => pageOf(roleGrants(), page);

const sessionsOf = (userId) => listSessions().filter((session) => session.userId === userId && session.status === 'ACTIVE');

/** The StaffUserView of a user: a customer's name masked, no other personal data. */
export function staffUserView(user) {
  const staffRoles = roleGrants().filter((grant) => grant.user.userId === user.userId).map(({ userRoleId, code, validFrom, expiresAt, grantReason }) => ({ userRoleId, code, validFrom, expiresAt, grantReason }));
  return { userId: user.userId, username: user.role === 'CUSTOMER' ? maskUsername(user.username) : user.username, role: user.role, status: user.status, activeSessions: sessionsOf(user.userId).length, staffRoles };
}
export function endUserSessions(userId, reason) {
  return sessionsOf(userId).filter((session) => revokeSession(session.sessionId, reason)).length;
}
/** Suspending ends every session of the user, like the backend. */
export function commitUserStatus(userId, status) {
  setMockUserStatus(userId, status);
  if (status === 'SUSPENDED') endUserSessions(userId, 'ACCOUNT_DISABLED');
  return staffUserView(findMockUserById(userId));
}

/** Takes one role away; it stops working on the holder's next request. Returns the StaffUserView, or null when there is no such grant. */
export function commitRevoke(userId, userRoleId) {
  const grant = roleGrants().find((item) => item.userRoleId === userRoleId && item.user.userId === userId);
  if (!grant) return null;
  revokeStaffGrant(userId, grant.code);
  return { grant, view: staffUserView(findMockUserById(userId)) };
}

const inList = (incident) => ({ ...incident, environment: 'staging', events: undefined, switches: undefined });
const inFull = (incident) => structuredClone({ ...incident, environment: 'staging' });
const find = (incidentId) => {
  ensure();
  return incidents.find((incident) => incident.incidentId === incidentId) ?? null;
};
export function listIncidents(openOnly) {
  ensure();
  return incidents.filter((incident) => !openOnly || incident.status !== 'CLOSED').map(inList);
}
export const readIncident = (incidentId) => (find(incidentId) ? inFull(find(incidentId)) : null);

const stepNow = (actorUserId, eventType, detail) => ({ incidentEventId: nextId++, eventType, actorUserId, actorType: 'HUMAN', occurredAt: authClock.nowIso(), detail });
export function commitIncident(actorUserId, { severity, serviceCode, summary }) {
  ensure();
  const incidentId = Math.max(...incidents.map((incident) => incident.incidentId)) + 1;
  incidents.unshift({ incidentId, incidentNumber: `INC-DEMO-${String(incidentId).padStart(4, '0')}`, severity, summary, serviceCode, detectedAt: authClock.nowIso(), ownerUserId: actorUserId, status: 'OPEN', events: [stepNow(actorUserId, 'DETECTED', `${severity} opened for ${serviceCode}`)], switches: [] });
  return readIncident(incidentId);
}
const STATUS_AFTER = { MITIGATED: 'MITIGATED', RECOVERED: 'RESOLVED', CLOSED: 'CLOSED' };
export function commitStep(actorUserId, incidentId, { eventType, detail }) {
  const incident = find(incidentId);
  incident.events.push(stepNow(actorUserId, eventType, detail));
  incident.status = STATUS_AFTER[eventType] ?? incident.status;
  return readIncident(incidentId);
}
/** A service switch that names an incident is listed on it, with a NOTE step (the same as the backend). */
export function linkSwitch(actorUserId, incidentId, serviceCode, action) {
  const serviceControlEventId = nextId++;
  find(incidentId).switches.push({ serviceControlEventId, serviceCode, action, effectiveAt: authClock.nowIso(), actorUserId });
  commitStep(actorUserId, incidentId, { eventType: 'NOTE', detail: `Service switch ${serviceControlEventId}: ${serviceCode} ${action}` });
}

export function readAssistant() {
  ensure();
  return { ...assistant };
}
export function changeAssistant(patch) {
  assistant = { ...readAssistant(), ...patch };
  return readAssistant();
}
