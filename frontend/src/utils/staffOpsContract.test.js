import { describe, expect, it } from 'vitest';
import { SERVICE_CODES, buildServiceChange, checkReason, isOffsetDateTime, jakartaLocalToOffset, normalizeChangedControl, normalizeDeadOutbox, normalizeOpsStatus, normalizeOutboxEvent, normalizeReplayedEvent, normalizeServiceControl, normalizeServiceControls } from './staffOpsContract.js';

/** Batch 21c: the Staff Ops contract (OpenAPI Staff, read only), strictly. */
const control = (code, extra = {}) => ({ serviceCode: code, enabled: true, lastChange: null, ...extra });
const six = () => SERVICE_CODES.map((code) => control(code));
const event = (extra = {}) => ({ outboxEventId: 5, aggregateType: 'notification', aggregateKey: 'REF-1', eventType: 'NOTIFICATION_EMAIL', dedupeKey: 'k:1', status: 'DEAD', attemptCount: 8, lastErrorCode: 'HANDLER_FAILED', lastAttemptAt: '2026-12-12T01:00:00Z', availableAt: '2026-12-12T01:00:00Z', createdAt: '2026-12-12T00:00:00Z', ...extra });
const status = (extra = {}) => ({ environment: 'staging', asOf: '2026-12-13T03:15:00Z', attention: ['OUTBOX_DEAD'], attentionAfterSeconds: 300, outbox: { due: 1, oldestDueAt: null, oldestDueAgeSeconds: null, expiredClaims: 0, dead: 2 }, settlements: { overdue: 0, oldestDueAt: null, oldestDueAgeSeconds: null }, unknownOrders: { count: 0, oldestSince: null, oldestAgeSeconds: null }, market: { newestQuoteAt: null, newestQuoteAgeSeconds: null }, documents: { pending: 0, oldestPendingAt: null, oldestPendingAgeSeconds: null, failed: 0 }, email: { queued: 0, oldestQueuedAt: null, oldestQueuedAgeSeconds: null }, scans: { pending: 0, oldestPendingAt: null, oldestPendingAgeSeconds: null, failed: 0 }, validation: { violations: 0 }, databasePool: { open: 5, inUse: 1, max: 20 }, ...extra });

describe('service controls', () => {
  it('knows exactly the six services of the contract', () => {
    expect(SERVICE_CODES).toEqual(['ORDER_SUBMISSION', 'SIMULATED_TRANSFERS', 'AI', 'COMMUNITY_POSTING', 'UPLOADS', 'MARKET_DATA']);
  });

  it('reads the six switches in the order of the contract, whatever order the server used, and keeps lastChange as sent', () => {
    const shuffled = [...six()].reverse();
    shuffled[0] = control('MARKET_DATA', { enabled: false, lastChange: { action: 'DISABLE', effectiveAt: '2026-12-13T01:00:00Z', expiresAt: '2026-12-14T01:00:00Z', reason: 'Umpan basi' } });
    const read = normalizeServiceControls({ environment: 'staging', data: shuffled });
    expect(read.map((item) => item.serviceCode)).toEqual(SERVICE_CODES);
    expect(read.at(-1)).toEqual({ serviceCode: 'MARKET_DATA', enabled: false, lastChange: { action: 'DISABLE', effectiveAt: '2026-12-13T01:00:00Z', expiresAt: '2026-12-14T01:00:00Z', reason: 'Umpan basi' } });
  });

  it.each([
    ['five services', { data: six().slice(1) }],
    ['seven services', { data: [...six(), control('AI')] }],
    ['a service twice', { data: [...six().slice(1), control('AI')] }],
    ['an unknown service', { data: [...six().slice(1), control('COMPLIANCE_X')] }],
    ['no data list', { environment: 'x' }],
    ['a non-boolean enabled', { data: [...six().slice(1), control('ORDER_SUBMISSION', { enabled: 'true' })] }],
    ['a bad lastChange', { data: [...six().slice(1), control('ORDER_SUBMISSION', { lastChange: { action: 'PAUSE', effectiveAt: '2026-12-13T01:00:00Z', expiresAt: null, reason: 'x' } })] }],
    ['an instant that is not UTC', { data: [...six().slice(1), control('ORDER_SUBMISSION', { lastChange: { action: 'ENABLE', effectiveAt: '2026-12-13T01:00:00+07:00', expiresAt: null, reason: 'x' } })] }],
  ])('refuses %s as a whole', (_name, body) => {
    expect(() => normalizeServiceControls(body)).toThrow(TypeError);
  });

  it('checks that the answer of a PUT is about the service that was asked', () => {
    expect(normalizeChangedControl({ environment: 'staging', ...control('AI') }, 'AI')).toEqual(control('AI'));
    expect(() => normalizeChangedControl(control('UPLOADS'), 'AI')).toThrow(TypeError);
    expect(() => normalizeServiceControl(null)).toThrow(TypeError);
  });
});

describe('operations status', () => {
  it('reads every number of the contract and splits the attention codes into known and unknown, without guessing a meaning', () => {
    const read = normalizeOpsStatus(status({ attention: ['OUTBOX_DEAD', 'OUTBOX_DEAD', 'FUTURE_CODE', 'bad code', 'SCANS_FAILED', 'POOL_FULL'], scans: { pending: 2, oldestPendingAt: null, oldestPendingAgeSeconds: 400, failed: 1 } }));
    expect(read.attention).toEqual(['OUTBOX_DEAD', 'SCANS_FAILED', 'POOL_FULL']);
    expect(read.scans).toEqual({ waiting: 2, oldestAgeSeconds: 400, failed: 1 });
    expect(read.unknownAttention).toEqual(['FUTURE_CODE']);
    expect(read.outbox.dead).toBe(2);
    expect(read.databasePool).toEqual({ open: 5, inUse: 1, max: 20 });
  });

  it.each([
    ['no asOf', { asOf: undefined }],
    ['a text count', { outbox: { due: '1', oldestDueAt: null, oldestDueAgeSeconds: null, expiredClaims: 0, dead: 0 } }],
    ['a negative count', { validation: { violations: -1 } }],
    ['a missing group', { databasePool: undefined }],
    ['a bad email count', { email: { queued: null } }],
    ['attention not a list', { attention: 'OUTBOX_DEAD' }],
    ['a non-text code', { attention: [5] }],
  ])('refuses %s', (_name, extra) => {
    expect(() => normalizeOpsStatus(status(extra))).toThrow(TypeError);
  });
});

describe('dead outbox', () => {
  it('keeps only the fields of the contract: a payload that should not be there is not copied', () => {
    const read = normalizeOutboxEvent({ ...event(), payload: { secret: 'x' }, token: 't' });
    expect(Object.keys(read).sort()).toEqual(['aggregateKey', 'aggregateType', 'attemptCount', 'availableAt', 'createdAt', 'dedupeKey', 'eventType', 'lastAttemptAt', 'lastErrorCode', 'outboxEventId', 'status']);
  });

  it('reads a page, and refuses a page with a repeated id, a bad status, an unsafe error category or no total', () => {
    expect(normalizeDeadOutbox({ data: [event(), event({ outboxEventId: 6 })], page: 1, pageSize: 20, total: 2 })).toMatchObject({ page: 1, pageSize: 20, total: 2 });
    for (const body of [
      { data: [event(), event()], page: 1, pageSize: 20, total: 2 },
      { data: [event({ status: 'LOST' })], page: 1, pageSize: 20, total: 1 },
      { data: [event({ lastErrorCode: '<script>alert(1)</script>' })], page: 1, pageSize: 20, total: 1 },
      { data: [event({ outboxEventId: 0 })], page: 1, pageSize: 20, total: 1 },
      { data: [event()], page: 1, pageSize: 20 },
      { data: 'x', page: 1, pageSize: 20, total: 0 },
    ]) expect(() => normalizeDeadOutbox(body)).toThrow(TypeError);
  });

  it('a replayed event is the one asked about and is not DEAD any more', () => {
    expect(normalizeReplayedEvent(event({ status: 'RETRY', attemptCount: 0 }), 5).status).toBe('RETRY');
    expect(() => normalizeReplayedEvent(event({ status: 'RETRY' }), 6)).toThrow(TypeError);
    expect(() => normalizeReplayedEvent(event({ status: 'DEAD' }), 5)).toThrow(TypeError);
  });
});

describe('the reason and the change', () => {
  it('reads the reason as the server does: trimmed, 10 to 400 characters AND at most 400 bytes', () => {
    expect(checkReason('   pendek   ').ok).toBe(false);
    expect(checkReason('1234567890').ok).toBe(true);
    expect(checkReason(`  ${'a'.repeat(10)}  `).value).toBe('aaaaaaaaaa');
    expect(checkReason('a'.repeat(400)).ok).toBe(true);
    expect(checkReason('a'.repeat(401)).ok).toBe(false);
    expect(checkReason('😀'.repeat(101)).ok).toBe(false); // 101 characters but 404 bytes
    expect(checkReason('😀'.repeat(100)).ok).toBe(true);
    expect(checkReason(null).ok).toBe(false);
  });

  it('builds the body: action and reason, expiresAt only for DISABLE and only in the future', () => {
    const now = Date.parse('2026-12-20T00:00:00Z');
    expect(buildServiceChange({ action: 'DISABLE', reason: ' Insiden 12: umpan basi ', expiresAt: '2026-12-21T00:00:00+07:00' }, now)).toEqual({ ok: true, body: { action: 'DISABLE', reason: 'Insiden 12: umpan basi', expiresAt: '2026-12-21T00:00:00+07:00' } });
    expect(buildServiceChange({ action: 'ENABLE', reason: 'Insiden selesai, aman' }, now)).toEqual({ ok: true, body: { action: 'ENABLE', reason: 'Insiden selesai, aman' } });
    expect(buildServiceChange({ action: 'ENABLE', reason: 'Insiden selesai, aman', expiresAt: '2026-12-21T00:00:00Z' }, now)).toMatchObject({ ok: false, problems: { expiresAt: expect.any(String) } });
    expect(buildServiceChange({ action: 'DISABLE', reason: 'Insiden 12: umpan basi', expiresAt: '2026-12-19T00:00:00Z' }, now)).toMatchObject({ ok: false, problems: { expiresAt: expect.any(String) } });
    expect(buildServiceChange({ action: 'DISABLE', reason: 'Insiden 12: umpan basi', expiresAt: '2026-12-20T00:00:00Z' }, now).ok).toBe(false); // not AFTER now
    expect(buildServiceChange({ action: 'DISABLE', reason: 'Insiden 12: umpan basi', expiresAt: 'invalid' }, now).ok).toBe(false);
    expect(buildServiceChange({ action: 'PAUSE', reason: 'pendek' }, now)).toMatchObject({ ok: false, problems: { action: expect.any(String), reason: expect.any(String) } });
  });

  it('reads a local date-time as Jakarta time, and refuses what is not one', () => {
    expect(jakartaLocalToOffset('2026-12-21T14:30')).toBe('2026-12-21T14:30:00+07:00');
    expect(jakartaLocalToOffset('2026-12-21T14:30:15')).toBe('2026-12-21T14:30:15+07:00');
    for (const value of ['', '2026-12-21', '2026-13-21T14:30', 'besok', null, undefined, 5]) expect(jakartaLocalToOffset(value), String(value)).toBeNull();
    expect(isOffsetDateTime('2026-12-21T14:30:00+07:00')).toBe(true);
    expect(isOffsetDateTime('2026-12-21T14:30')).toBe(false);
  });
});
