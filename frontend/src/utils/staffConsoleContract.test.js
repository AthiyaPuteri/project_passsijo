import { describe, expect, it } from 'vitest';
import { buildIncident, buildIncidentStep, buildReason, dayEnd, dayStart, normalizeAssistants, normalizeAuditEvents, normalizeIncident, normalizeIncidents, normalizeRevokedUser, normalizeRoleGrants, normalizeStaffUser } from './staffConsoleContract.js';

const page = (...data) => ({ data, page: 1, pageSize: 20, total: data.length });
const EVENT = { auditEventId: 9, occurredAt: '2026-12-27T01:00:00Z', actor: { userId: 7, username: 'admin' }, action: 'LATER_ACTION', resourceType: 'app_user', resourceKey: '7', metadata: { reason: 'x', count: 3 } };
const GRANT = { userRoleId: 5, code: 'SUPPORT', user: { userId: 3, username: 'sinta' }, validFrom: '2026-12-01T01:00:00Z', expiresAt: null, grantReason: null, grantedBy: null };
const INCIDENT = { incidentId: 4, incidentNumber: 'INC-1', severity: 'SEV2', summary: 'Harga berhenti', serviceCode: 'MARKET_DATA', detectedAt: '2026-12-27T01:00:00Z', status: 'OPEN' };

describe('the answers of the staff tools', () => {
  it('reads an audit page: an unknown action stays text, the system has no actor, the details are text', () => {
    const { items } = normalizeAuditEvents(page(EVENT, { ...EVENT, auditEventId: 8, actor: null, metadata: null }));
    expect(items[0]).toMatchObject({ action: 'LATER_ACTION', actor: { userId: 7, username: 'admin' }, details: [['reason', 'x'], ['count', '3']] });
    expect(items[1]).toMatchObject({ actor: null, details: [] });
  });

  it('refuses an audit page that repeats a record or has one without a time', () => {
    expect(() => normalizeAuditEvents(page(EVENT, EVENT))).toThrow(TypeError);
    expect(() => normalizeAuditEvents(page({ ...EVENT, occurredAt: 'kemarin' }))).toThrow(TypeError);
  });

  it('reads who holds a role, and a revoke only when the grant is really gone from the right person', () => {
    expect(normalizeRoleGrants(page(GRANT)).items[0]).toMatchObject({ userRoleId: 5, code: 'SUPPORT', user: { username: 'sinta' }, expiresAt: null });
    const asked = { userId: 3, userRoleId: 5 };
    expect(normalizeRevokedUser({ userId: 3, staffRoles: [] }, asked)).toEqual(asked);
    expect(() => normalizeRevokedUser({ userId: 3, staffRoles: [{ userRoleId: 5 }] }, asked)).toThrow(TypeError);
    expect(() => normalizeRevokedUser({ userId: 4, staffRoles: [] }, asked)).toThrow(TypeError);
  });

  it('reads one account, and refuses a kind or status it does not know', () => {
    const account = { userId: 3, username: 'sinta', role: 'STAFF', status: 'ACTIVE', activeSessions: 1, staffRoles: [{ code: 'SUPPORT' }] };
    expect(normalizeStaffUser(account)).toEqual({ userId: 3, username: 'sinta', role: 'STAFF', status: 'ACTIVE', activeSessions: 1, roleCodes: ['SUPPORT'] });
    for (const wrong of [{ role: 'ROBOT' }, { status: 'PAUSED' }, { activeSessions: -1 }, { staffRoles: null }]) expect(() => normalizeStaffUser({ ...account, ...wrong })).toThrow(TypeError);
  });

  it('reads an incident with and without its steps, and refuses a state it does not know', () => {
    expect(normalizeIncidents({ data: [INCIDENT] })[0]).toMatchObject({ incidentId: 4, events: [], switches: [] });
    expect(normalizeIncident({ ...INCIDENT, events: [{ incidentEventId: 1, eventType: 'DETECTED', occurredAt: INCIDENT.detectedAt, detail: 'x' }] }).events).toHaveLength(1);
    expect(() => normalizeIncident({ ...INCIDENT, status: 'PAUSED' })).toThrow(TypeError);
  });

  it('reads the one learning assistant', () => {
    const item = { code: 'EDUCATION', enabled: true, modelApproved: false, model: 'm', promptVersion: 'p' };
    expect(normalizeAssistants({ data: [item] })).toEqual({ enabled: true, modelApproved: false, model: 'm', promptVersion: 'p' });
    expect(() => normalizeAssistants({ data: [] })).toThrow(TypeError);
    expect(() => normalizeAssistants({ data: [{ ...item, enabled: 'yes' }] })).toThrow(TypeError);
  });
});

describe('the forms of the staff tools', () => {
  it('trim the text and refuse one that is too short, at its own field', () => {
    expect(buildReason({ reason: '  Peran tidak lagi diperlukan ' })).toEqual({ ok: true, body: { reason: 'Peran tidak lagi diperlukan' } });
    expect(buildReason({ reason: 'pendek' }).problems).toHaveProperty('reason');
    expect(buildIncident({ severity: 'SEV1', serviceCode: 'AI', summary: 'x' }).problems).toHaveProperty('summary');
    expect(buildIncidentStep({ eventType: 'NOTE', detail: 'ok' }).problems).toHaveProperty('detail');
    expect(buildIncidentStep({ eventType: 'NOTE', detail: 'pulih' })).toEqual({ ok: true, body: { eventType: 'NOTE', detail: 'pulih' } });
  });

  it('a day of the filter is a whole day in Jakarta', () => {
    expect([dayStart('2026-12-27'), dayEnd('2026-12-27')]).toEqual(['2026-12-26T17:00:00.000Z', '2026-12-27T16:59:59.999Z']);
  });
});
