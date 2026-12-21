import { describe, expect, it } from 'vitest';
import { checkDuration, checkReason, normalizeDecision, normalizeRestriction, parseUserIdInput } from './staffModerationContract.js';
import { canUseStaffModeration, consequenceOf, decisionsFor } from './staffModerationPermissions.js';
import { canUseStaffPage } from './staffPermissions.js';
import { classifyStaffWriteFailure } from './staffWriteOutcome.js';

/** Batch 21e: the contract, the reason and length checks, and the permission model of Staff Moderation. Pure. */
const staff = (...codes) => ({ role: 'STAFF', status: 'ACTIVE', userId: 901, staffRoles: codes.map((code) => (typeof code === 'string' ? { code, expiresAt: null } : code)) });

describe('who may use moderation: only an ACTIVE MODERATOR grant', () => {
  it('MODERATOR, alone or with other grants', () => {
    expect(canUseStaffModeration(staff('MODERATOR'))).toBe(true);
    expect(canUseStaffModeration(staff('SUPPORT', 'MODERATOR'))).toBe(true);
    expect(canUseStaffModeration(staff('ADMIN', 'MODERATOR', 'RESEARCH_PUBLISHER'))).toBe(true);
  });

  it('ADMIN is not a superuser; nor any other grant, an unknown one, an expired MODERATOR, a suspended account, a customer, or nobody', () => {
    for (const user of [staff('ADMIN'), staff('SUPPORT'), staff('RESEARCH_PUBLISHER'), staff('TRADING_OPS', 'AI_OPS', 'SECURITY_OPS'), staff('COMPLIANCE'), staff(), staff({ code: 'MODERATOR', expiresAt: '2020-01-01T00:00:00Z' }), { ...staff('MODERATOR'), status: 'SUSPENDED' }, { role: 'CUSTOMER', staffRoles: [{ code: 'MODERATOR', expiresAt: null }] }, null, undefined]) expect(canUseStaffModeration(user)).toBe(false);
  });

  it('is the same rule as the page of the menu (STAFF_PAGES.moderation)', () => {
    for (const user of [staff('MODERATOR'), staff('ADMIN'), staff('SUPPORT', 'MODERATOR'), staff()]) expect(canUseStaffModeration(user)).toBe(canUseStaffPage(user, 'moderation'));
  });
});

describe('which decisions a revision takes (a hint: the server decides)', () => {
  const rev = (status, isCurrentRevision = true) => ({ isCurrentRevision, post: { status } });
  const available = (revision) => decisionsFor(revision).filter((item) => item.available).map((item) => item.action);

  it('a published post takes all five, on a current or an old revision', () => {
    expect(available(rev('PUBLISHED'))).toEqual(['KEEP', 'HIDE', 'REMOVE', 'WARN', 'RESTRICT']);
    expect(available(rev('PUBLISHED', false))).toEqual(['KEEP', 'HIDE', 'REMOVE', 'WARN', 'RESTRICT']);
  });

  it('KEEP of a held or hidden post is only for the CURRENT revision (it would publish the text); the others stay possible', () => {
    for (const status of ['HELD_FOR_REVIEW', 'HIDDEN']) {
      expect(available(rev(status))).toEqual(['KEEP', 'HIDE', 'REMOVE', 'WARN', 'RESTRICT']);
      expect(available(rev(status, false))).toEqual(['HIDE', 'REMOVE', 'WARN', 'RESTRICT']);
      expect(decisionsFor(rev(status, false))[0]).toEqual({ action: 'KEEP', available: false, why: 'REVISION_NOT_CURRENT' });
    }
  });

  it('a removed post takes nothing, and a status that is not known takes nothing (fail closed)', () => {
    expect(available(rev('REMOVED'))).toEqual([]);
    expect(decisionsFor(rev('REMOVED')).every((item) => item.why === 'POST_REMOVED')).toBe(true);
    expect(available(rev('SOMETHING_NEW'))).toEqual([]);
    expect(decisionsFor(rev('SOMETHING_NEW'))[0].why).toBe('UNKNOWN_STATUS');
  });

  it('says what a decision does', () => {
    expect(consequenceOf('KEEP', rev('HELD_FOR_REVIEW'))).toEqual({ postAfter: 'PUBLISHED', reports: 'DISMISSED', closes: 'revision', authorTold: true, restricts: false });
    expect(consequenceOf('KEEP', rev('PUBLISHED'))).toMatchObject({ postAfter: null, authorTold: false });
    expect(consequenceOf('HIDE', rev('PUBLISHED'))).toMatchObject({ postAfter: 'HIDDEN', closes: 'post', reports: 'RESOLVED' });
    expect(consequenceOf('HIDE', rev('HIDDEN'))).toMatchObject({ postAfter: null });
    expect(consequenceOf('REMOVE', rev('PUBLISHED'))).toMatchObject({ postAfter: 'REMOVED', closes: 'post' });
    expect(consequenceOf('WARN', rev('PUBLISHED'))).toMatchObject({ postAfter: null, closes: 'revision', restricts: false });
    expect(consequenceOf('RESTRICT', rev('PUBLISHED'))).toMatchObject({ restricts: true });
  });
});

describe('the reason of the backend: trimmed, 10..400 characters AND at most 400 bytes', () => {
  it('accepts the limits and sends the trimmed text', () => {
    expect(checkReason('  1234567890  ')).toEqual({ ok: true, value: '1234567890', problem: null });
    expect(checkReason('a'.repeat(400)).ok).toBe(true);
    expect(checkReason('é'.repeat(200)).ok).toBe(true); // 200 characters, 400 bytes
  });

  it('refuses short, long, long in bytes only, empty, and not text', () => {
    expect(checkReason('123456789').ok).toBe(false);
    expect(checkReason('          ').ok).toBe(false);
    expect(checkReason('a'.repeat(401)).problem).toMatch(/400 karakter/);
    expect(checkReason('é'.repeat(201)).problem).toMatch(/400 byte/);
    expect(checkReason('😀'.repeat(101)).problem).toMatch(/400 byte/); // 101 characters, 404 bytes
    expect(checkReason('😀'.repeat(100)).ok).toBe(true);
    for (const value of [null, undefined, 5, {}, []]) expect(checkReason(value).ok).toBe(false);
  });

  it('does not change the text but its ends (the server does not clean it: it only trims)', () => {
    expect(checkReason('Baris satu\r\nbaris dua  ').value).toBe('Baris satu\r\nbaris dua');
  });
});

describe('the length of a restriction', () => {
  it('empty or absent is until revoked; 1 to 365 whole days otherwise', () => {
    for (const raw of ['', '  ', null, undefined]) expect(checkDuration(raw)).toEqual({ ok: true, value: null, problem: null });
    expect(checkDuration('1').value).toBe(1);
    expect(checkDuration(' 365 ').value).toBe(365);
    expect(checkDuration(30).value).toBe(30);
    for (const raw of ['0', '366', '-1', '1.5', '1e2', 'abc', '007', '１２', '99999']) expect(checkDuration(raw).ok, raw).toBe(false);
  });
});

describe('an exact user id', () => {
  it('is a positive whole number as plain digits, nothing else', () => {
    expect(parseUserIdInput(' 102 ')).toBe(102);
    for (const raw of ['', '0', '-1', '1.5', '1e3', '0102', 'abc', '12 34', '1'.repeat(16), null, 5]) expect(parseUserIdInput(raw), String(raw)).toBeNull();
  });
});

describe('the restriction and the decision, read strictly', () => {
  const restriction = { restrictionId: 1, scope: 'POSTING', startsAt: '2026-12-20T01:00:00Z', endsAt: null, reason: 'x', decidedBy: 'HUMAN', sourceActionId: null, active: true, revokedAt: null, revokeReason: null };
  it('reads a restriction, also of the scope the moderator can not grant (an old one)', () => {
    expect(normalizeRestriction(restriction)).toEqual(restriction);
    expect(normalizeRestriction({ ...restriction, scope: 'ACCOUNT_ACCESS' }).scope).toBe('ACCOUNT_ACCESS');
  });

  it('refuses what the contract does not allow', () => {
    for (const bad of [{ scope: 'ALL' }, { decidedBy: 'ROBOT' }, { active: 'yes' }, { startsAt: '2026-12-20 01:00' }, { restrictionId: '1' }, { endsAt: 'soon' }, { active: true, revokedAt: '2026-12-20T02:00:00Z' }, { reason: 5 }]) expect(() => normalizeRestriction({ ...restriction, ...bad }), JSON.stringify(bad)).toThrow(TypeError);
    expect(() => normalizeRestriction(null)).toThrow(TypeError);
  });

  it('reads a decision and refuses an unknown action', () => {
    const decision = { actionId: 1, action: 'KEEP', reason: 'x', postId: 2, postRevisionId: 2001, revisionNo: 1, postStatus: 'PUBLISHED', reportId: null, closedReportIds: [3], restriction: null, createdAt: '2026-12-20T01:00:00Z' };
    expect(normalizeDecision(decision).closedReportIds).toEqual([3]);
    expect(() => normalizeDecision({ ...decision, action: 'BAN' })).toThrow(TypeError);
    expect(() => normalizeDecision({ ...decision, closedReportIds: [0] })).toThrow(TypeError);
  });
});

describe('what a failed write is', () => {
  it('uncertain when marked, not sent when it never left, rejected for a status, and uncertain for anything unknown', () => {
    expect(classifyStaffWriteFailure({ outcomeUncertain: true, status: 409 })).toBe('uncertain');
    expect(classifyStaffWriteFailure({ code: 'REQUEST_ABORTED' })).toBe('not-sent');
    expect(classifyStaffWriteFailure({ status: 409, outcomeUncertain: false })).toBe('rejected');
    expect(classifyStaffWriteFailure(new Error('x'))).toBe('uncertain');
  });
});
