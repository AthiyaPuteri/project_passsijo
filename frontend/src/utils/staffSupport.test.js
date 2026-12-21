import { describe, expect, it } from 'vitest';
import { cleanMessageText, checkMessageText, checkResolutionNote, normalizeStaffCase, normalizeStaffCaseDetail, normalizeStaffCaseList, normalizeStaffMessage } from './staffSupportContract.js';
import { canReadAnyCase, canUseStaffSupport, caseActionsFor } from './staffSupportPermissions.js';

/** Batch 21d: the Staff Support contract (OpenAPI Staff, Support, read only) and the permission hints, strictly. */
const message = (extra = {}) => ({ messageId: 1, authorType: 'CUSTOMER', authorUsername: 'nasabah', visibility: 'CUSTOMER', body: 'Halo', createdAt: '2026-12-13T01:00:00Z', ...extra });
const supportCase = (extra = {}) => ({
  caseId: 5, caseNumber: 'SUP-20261213-ABC234', subject: 'Judul kasus', category: 'TRADING', priority: 'NORMAL', status: 'OPEN', orderId: null, paperTransferId: null, openedAt: '2026-12-13T01:00:00Z',
  firstResponseDueAt: '2026-12-14T01:00:00Z', firstRespondedAt: null, resolvedAt: null, customer: { userId: 9, username: 'nasabah' }, assignedTo: null, resolutionDueAt: '2026-12-18T01:00:00Z', slaPolicyVersion: 'SIM-SLA-1', ...extra,
});
const staff = (...codes) => ({ userId: 3, username: 'sinta_ops', role: 'STAFF', status: 'ACTIVE', staffRoles: codes.map((code) => ({ code, expiresAt: null })) });

describe('messages: the visibility is exactly CUSTOMER or INTERNAL', () => {
  it('reads both, keeps only the contract fields', () => {
    expect(normalizeStaffMessage(message({ visibility: 'INTERNAL', authorType: 'STAFF', extra: 'x' }))).toEqual({ messageId: 1, authorType: 'STAFF', authorUsername: 'nasabah', visibility: 'INTERNAL', body: 'Halo', createdAt: '2026-12-13T01:00:00Z' });
  });

  it.each([['PUBLIC'], ['customer'], [''], [null], [undefined], [1], [['CUSTOMER']], [{}]])('refuses a message whose visibility is %j (never read as customer-visible)', (visibility) => {
    expect(() => normalizeStaffMessage(message({ visibility }))).toThrow(TypeError);
    expect(() => normalizeStaffCaseDetail(supportCase({ messages: [message(), message({ messageId: 2, visibility })] }), 5)).toThrow(TypeError);
  });

  it.each([[{ authorType: 'ADMIN' }], [{ messageId: 0 }], [{ createdAt: 'kemarin' }], [{ authorUsername: '' }], [{ body: 5 }]])('refuses a malformed message %j', (extra) => {
    expect(() => normalizeStaffMessage(message(extra))).toThrow(TypeError);
  });
});

describe('cases', () => {
  it('reads a case with messages, and a list without messages; an OPEN case has no agent, an ASSIGNED case has one', () => {
    expect(normalizeStaffCase(supportCase(), { withMessages: false }).assignedTo).toBeNull();
    const assigned = supportCase({ status: 'ASSIGNED', assignedTo: { userId: 3, username: 'sinta_ops' }, messages: [message()] });
    expect(normalizeStaffCase(assigned, { withMessages: true }).messages).toHaveLength(1);
    expect(() => normalizeStaffCase(supportCase({ status: 'ASSIGNED' }), { withMessages: false })).toThrow(TypeError);
    expect(() => normalizeStaffCase(supportCase({ assignedTo: { userId: 3, username: 'x' } }), { withMessages: false })).toThrow(TypeError);
    expect(() => normalizeStaffCase(supportCase({ messages: [message()] }), { withMessages: false })).toThrow(TypeError);
    expect(() => normalizeStaffCase(supportCase(), { withMessages: true })).toThrow(TypeError);
  });

  it.each([[{ status: 'REOPENED' }], [{ category: 'BILLING' }], [{ priority: 'CRITICAL' }], [{ caseNumber: 'BEBAS' }], [{ caseId: 0 }], [{ openedAt: '2026-12-13' }], [{ customer: null }], [{ customer: { userId: 0, username: 'x' } }], [{ orderId: 'a' }]])('refuses %j', (extra) => {
    expect(() => normalizeStaffCase(supportCase(extra), { withMessages: false })).toThrow(TypeError);
  });

  it('knows the contract\'s statuses, including CLOSED and the category APPEAL, which a customer can not choose', () => {
    expect(normalizeStaffCase(supportCase({ status: 'CLOSED', assignedTo: { userId: 3, username: 'x' }, category: 'APPEAL' }), { withMessages: false })).toMatchObject({ status: 'CLOSED', category: 'APPEAL' });
  });

  it('a list must be the scope and the page that were asked, with no repeated case; a detail must be the case that was asked', () => {
    const body = { data: [supportCase(), supportCase({ caseId: 6, caseNumber: 'SUP-20261213-ABC235' })], page: 1, pageSize: 20, total: 2, scope: 'queue' };
    expect(normalizeStaffCaseList(body, { scope: 'queue', page: 1, pageSize: 20 }).items).toHaveLength(2);
    for (const asked of [{ scope: 'all', page: 1, pageSize: 20 }, { scope: 'queue', page: 2, pageSize: 20 }, { scope: 'queue', page: 1, pageSize: 10 }]) expect(() => normalizeStaffCaseList(body, asked)).toThrow(TypeError);
    expect(() => normalizeStaffCaseList({ ...body, data: [supportCase(), supportCase()] }, { scope: 'queue', page: 1, pageSize: 20 })).toThrow(TypeError);
    expect(() => normalizeStaffCaseList({ ...body, total: -1 }, { scope: 'queue', page: 1, pageSize: 20 })).toThrow(TypeError);
    expect(() => normalizeStaffCaseDetail(supportCase({ messages: [] }), 6)).toThrow(TypeError);
  });
});

describe('the text the server reads', () => {
  it('cleans like the backend: NFC, \\n line ends, no control characters, no trailing spaces, at most one empty line, trimmed', () => {
    expect(cleanMessageText('  a \r\n\r\n\r\n\r\nb\u0007 ')).toBe('a\n\nb');
    expect(cleanMessageText('e\u0301')).toBe('\u00e9');
  });

  it('a message is 1 to 4000 characters AND at most 4000 bytes; a resolution note is 10 to 4000', () => {
    expect(checkMessageText('').ok).toBe(false);
    expect(checkMessageText('   ').ok).toBe(false);
    expect(checkMessageText('a'.repeat(4000)).ok).toBe(true);
    expect(checkMessageText('a'.repeat(4001)).ok).toBe(false);
    expect(checkMessageText('😀'.repeat(1000)).ok).toBe(true);
    expect(checkMessageText('😀'.repeat(1001)).ok).toBe(false);
    expect(checkMessageText(null).ok).toBe(false);
    expect(checkResolutionNote('123456789').ok).toBe(false);
    expect(checkResolutionNote('1234567890').ok).toBe(true);
    expect(checkResolutionNote(`  ${'x'.repeat(9)}  `).ok).toBe(false); // trimmed first
  });
});

describe('permissions: SUPPORT or ADMIN, and ADMIN is not the agent', () => {
  it('only SUPPORT and ADMIN open Staff Support; MODERATOR, RESEARCH_PUBLISHER, the Ops grants, an unknown grant and a customer do not', () => {
    for (const code of ['SUPPORT', 'ADMIN']) expect(canUseStaffSupport(staff(code))).toBe(true);
    for (const code of ['MODERATOR', 'RESEARCH_PUBLISHER', 'TRADING_OPS', 'AI_OPS', 'SECURITY_OPS', 'COMPLIANCE']) expect(canUseStaffSupport(staff(code)), code).toBe(false);
    expect(canUseStaffSupport(staff('MODERATOR', 'SUPPORT'))).toBe(true);
    expect(canUseStaffSupport({ role: 'CUSTOMER', staffRoles: [{ code: 'ADMIN', expiresAt: null }] })).toBe(false);
    expect(canUseStaffSupport({ ...staff('ADMIN'), status: 'SUSPENDED' })).toBe(false);
    expect(canUseStaffSupport(null)).toBe(false);
    expect(canReadAnyCase(staff('ADMIN'))).toBe(true);
    expect(canReadAnyCase(staff('SUPPORT'))).toBe(false);
  });

  it('can take only an OPEN case nobody has; can work only on my ASSIGNED case; ADMIN who is not the agent reads only', () => {
    const open = supportCase();
    const mine = supportCase({ status: 'ASSIGNED', assignedTo: { userId: 3, username: 'sinta_ops' } });
    const theirs = supportCase({ status: 'ASSIGNED', assignedTo: { userId: 4, username: 'lain' } });
    const done = supportCase({ status: 'RESOLVED', assignedTo: { userId: 3, username: 'sinta_ops' } });
    expect(caseActionsFor(open, staff('SUPPORT'))).toMatchObject({ canAssign: true, canWork: false });
    expect(caseActionsFor(mine, staff('SUPPORT'))).toMatchObject({ canAssign: false, canWork: true, why: 'mine' });
    expect(caseActionsFor(theirs, staff('SUPPORT'))).toMatchObject({ canAssign: false, canWork: false, why: 'other' });
    expect(caseActionsFor(theirs, { ...staff('ADMIN'), userId: 907 })).toMatchObject({ canAssign: false, canWork: false });
    expect(caseActionsFor(done, staff('SUPPORT'))).toMatchObject({ canAssign: false, canWork: false, why: 'resolved' });
    expect(caseActionsFor(open, staff('MODERATOR'))).toMatchObject({ canAssign: false, canWork: false });
    expect(caseActionsFor(mine, staff('MODERATOR'))).toMatchObject({ canWork: false });
  });
});
