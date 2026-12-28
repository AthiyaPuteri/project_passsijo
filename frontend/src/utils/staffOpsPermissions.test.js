import { describe, expect, it } from 'vitest';
import { SERVICE_CODES } from './staffOpsContract.js';
import { canApproveLegalText, canChangeAccount, canReadDeadOutbox, canReadOpsStatus, canReadRoleGrants, canReadServiceControls, canReplayOutbox, canRevokeRole, canRunAssistant, canSwitchService, switchableServices } from './staffOpsPermissions.js';

/** Batch 21c: what a grant allows in Staff Ops (the matrix of the backend, written out). Reading is never writing, and ADMIN is not a superuser. */
const staff = (...codes) => ({ userId: 1, username: 'x', role: 'STAFF', status: 'ACTIVE', staffRoles: codes.map((code) => ({ code, expiresAt: null })) });
const TRADING = ['ORDER_SUBMISSION', 'SIMULATED_TRANSFERS', 'MARKET_DATA'];

describe('the matrix', () => {
  it.each([
    ['TRADING_OPS', { status: true, queue: true, controls: true, replay: true, switches: TRADING }],
    ['AI_OPS', { status: false, queue: false, controls: true, replay: false, switches: ['AI'] }],
    ['SECURITY_OPS', { status: true, queue: true, controls: true, replay: false, switches: SERVICE_CODES }],
    ['ADMIN', { status: true, queue: true, controls: true, replay: true, switches: SERVICE_CODES }],
    ['SUPPORT', { status: false, queue: false, controls: false, replay: false, switches: [] }],
    ['MODERATOR', { status: false, queue: false, controls: false, replay: false, switches: [] }],
    ['RESEARCH_PUBLISHER', { status: false, queue: false, controls: false, replay: false, switches: [] }],
    ['COMPLIANCE', { status: false, queue: false, controls: false, replay: false, switches: [] }],
  ])('%s', (grant, expected) => {
    const user = staff(grant);
    expect(canReadOpsStatus(user)).toBe(expected.status);
    expect(canReadDeadOutbox(user)).toBe(expected.queue);
    expect(canReadServiceControls(user)).toBe(expected.controls);
    expect(canReplayOutbox(user)).toBe(expected.replay);
    expect(switchableServices(user)).toEqual(expected.switches);
  });

  it('SECURITY_OPS can look at the queue and can not replay it; AI_OPS can not touch ORDER_SUBMISSION; TRADING_OPS can not touch AI', () => {
    expect(canReadDeadOutbox(staff('SECURITY_OPS'))).toBe(true);
    expect(canReplayOutbox(staff('SECURITY_OPS'))).toBe(false);
    expect(canSwitchService(staff('AI_OPS'), 'ORDER_SUBMISSION')).toBe(false);
    expect(canSwitchService(staff('TRADING_OPS'), 'AI')).toBe(false);
    expect(canSwitchService(staff('TRADING_OPS'), 'COMMUNITY_POSTING')).toBe(false);
    expect(canSwitchService(staff('TRADING_OPS'), 'UPLOADS')).toBe(false);
  });

  it('SECURITY_OPS and ADMIN see roles and change customers; only ADMIN changes staff; nobody changes the own or a SYSTEM account', () => {
    const [security, admin, ai] = [staff('SECURITY_OPS'), staff('ADMIN'), staff('AI_OPS')];
    expect([security, admin, ai].map((user) => canReadRoleGrants(user))).toEqual([true, true, false]);
    expect([security, admin].map((user) => canRevokeRole(user, 2))).toEqual([false, true]);
    expect(canRevokeRole(admin, 1)).toBe(false);
    expect([security, admin, ai].map((user) => canChangeAccount(user, { userId: 2, role: 'CUSTOMER' }))).toEqual([true, true, false]);
    expect([security, admin].map((user) => canChangeAccount(user, { userId: 2, role: 'STAFF' }))).toEqual([false, true]);
    expect([{ userId: 1, role: 'STAFF' }, { userId: 2, role: 'SYSTEM' }].map((target) => canChangeAccount(admin, target))).toEqual([false, false]);
    expect([security, admin, ai].map((user) => canRunAssistant(user))).toEqual([false, true, true]);
    expect([security, admin, ai].map((user) => canApproveLegalText(user))).toEqual([false, true, false]);
  });

  it('several grants have the union of what each allows, and nothing more', () => {
    const user = staff('TRADING_OPS', 'AI_OPS');
    expect(switchableServices(user)).toEqual(['ORDER_SUBMISSION', 'SIMULATED_TRANSFERS', 'AI', 'MARKET_DATA']);
    expect(canReplayOutbox(user)).toBe(true);
    expect(canReplayOutbox(staff('AI_OPS', 'SECURITY_OPS'))).toBe(false);
    expect(canReadOpsStatus(staff('AI_OPS', 'SUPPORT'))).toBe(false);
  });

  it('fails closed: a customer, a malformed profile, an unknown service, an expired grant and a suspended user get nothing', () => {
    expect(switchableServices({ role: 'CUSTOMER', staffRoles: [{ code: 'ADMIN', expiresAt: null }] })).toEqual([]);
    for (const user of [null, undefined, {}, 'ADMIN', { role: 'STAFF', staffRoles: 'ADMIN' }, { role: 'STAFF', staffRoles: [{ code: 'admin', expiresAt: null }] }, { role: 'STAFF', staffRoles: [{ code: ' ADMIN', expiresAt: null }] }]) {
      expect(canReplayOutbox(user)).toBe(false);
      expect(canSwitchService(user, 'AI')).toBe(false);
    }
    for (const service of ['__proto__', 'constructor', 'ai', '', null, 5, 'COMPLIANCE']) expect(canSwitchService(staff('ADMIN'), service), String(service)).toBe(false);
    expect(canReplayOutbox({ ...staff('ADMIN'), staffRoles: [{ code: 'ADMIN', expiresAt: '2026-01-01T00:00:00Z' }] }, Date.parse('2026-12-20T00:00:00Z'))).toBe(false);
    expect(canReplayOutbox({ ...staff('ADMIN'), status: 'SUSPENDED' })).toBe(false);
  });
});
