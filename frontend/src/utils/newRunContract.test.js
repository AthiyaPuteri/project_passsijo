// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { accountPathOf, buildNewRunRequest, isNewRunRequest, newRunBodyOf, newRunFingerprintOf, newRunPathOf, normalizeAccountRunsView, normalizeNewRun } from './newRunContract.js';

const answer = (over = {}) => ({ accountId: 1, previousPaperRunId: 2, paperRunId: 3, startedAt: '2026-12-17T04:00:00Z', rulesVersion: 'SIM-RULES-1.2', startingCash: '1000000.00', ...over });

describe('buildNewRunRequest (Batch 15c; OpenAPI POST /accounts/{accountId}/runs)', () => {
  it('builds the intent with the account and the run to replace, and freezes it', () => {
    const built = buildNewRunRequest({ accountId: 1, currentPaperRunId: 2 });
    expect(built).toEqual({ ok: true, request: { accountId: 1, currentPaperRunId: 2 } });
    expect(Object.isFrozen(built.request)).toBe(true);
    expect(isNewRunRequest(built.request)).toBe(true);
  });

  it.each([[0], [-1], [1.5], ['2'], [null], [undefined], [2 ** 53], [Number.NaN], [true]])('refuses currentPaperRunId %j (it is required, a positive whole number)', (value) => {
    expect(buildNewRunRequest({ accountId: 1, currentPaperRunId: value })).toEqual({ ok: false, field: 'currentPaperRunId', reason: 'NOT_A_POSITIVE_ID' });
  });

  it('refuses a missing or invalid account, and an input that is not an object', () => {
    expect(buildNewRunRequest({ accountId: null, currentPaperRunId: 2 }).field).toBe('accountId');
    expect(buildNewRunRequest({ accountId: 0, currentPaperRunId: 2 }).field).toBe('accountId');
    for (const input of [null, undefined, 'x', [], 42]) expect(buildNewRunRequest(input)).toMatchObject({ ok: false, field: 'input' });
  });

  it('never chooses a run for the user: with no run to replace there is no request (no default, no "latest run")', () => {
    expect(buildNewRunRequest({ accountId: 1 }).ok).toBe(false);
    expect(buildNewRunRequest({ accountId: 1, currentPaperRunId: undefined }).ok).toBe(false);
  });
});

describe('the wire form', () => {
  it('only currentPaperRunId is on the wire (the account is in the path); extra fields make it not a request; the body is a NEW object each time', () => {
    const { request } = buildNewRunRequest({ accountId: 1, currentPaperRunId: 2 });
    const body = newRunBodyOf(request);
    expect(body).toEqual({ currentPaperRunId: 2 });
    expect(Object.keys(body)).toEqual(['currentPaperRunId']);
    body.currentPaperRunId = 99;
    body.startingCash = '1.00';
    expect(newRunBodyOf(request)).toEqual({ currentPaperRunId: 2 });
    expect(request.currentPaperRunId).toBe(2);
    expect(isNewRunRequest({ ...request, startingCash: '1.00' })).toBe(false);
    expect(isNewRunRequest({ accountId: 1 })).toBe(false);
    expect(isNewRunRequest({ accountId: 1, currentPaperRunId: '2' })).toBe(false);
    expect(isNewRunRequest(null)).toBe(false);
  });

  it('the path holds the account id only', () => {
    expect(newRunPathOf(7)).toBe('/accounts/7/runs');
  });

  it('the fingerprint is the account and the run to replace: the same text for the same intent, another for another run', () => {
    const a = buildNewRunRequest({ accountId: 1, currentPaperRunId: 2 }).request;
    const b = buildNewRunRequest({ accountId: 1, currentPaperRunId: 3 }).request;
    expect(newRunFingerprintOf(a)).toBe(newRunFingerprintOf({ currentPaperRunId: 2, accountId: 1 }));
    expect(newRunFingerprintOf(a)).not.toBe(newRunFingerprintOf(b));
  });
});

describe('normalizeNewRun: the 201 answer', () => {
  it('reads the server\'s own identities and figures as given', () => {
    expect(normalizeNewRun(answer())).toEqual(answer());
  });

  it('the three identities are required (the new run id is never made here); a missing, zero, negative or non-integer one is refused', () => {
    for (const field of ['accountId', 'previousPaperRunId', 'paperRunId']) {
      for (const value of [undefined, null, 0, -1, 1.5, '3']) expect(() => normalizeNewRun(answer({ [field]: value })), `${field} ${String(value)}`).toThrow(TypeError);
    }
  });

  it('the new run can not be the run it replaces', () => {
    expect(() => normalizeNewRun(answer({ paperRunId: 2 }))).toThrow(/replaces/);
  });

  it('startedAt, rulesVersion and startingCash are optional; absent they are null: never made up, and a missing startingCash is NOT zero', () => {
    const minimal = normalizeNewRun({ accountId: 1, previousPaperRunId: 2, paperRunId: 3 });
    expect(minimal).toEqual({ accountId: 1, previousPaperRunId: 2, paperRunId: 3, startedAt: null, rulesVersion: null, startingCash: null });
    expect(minimal.startingCash).not.toBe('0.00');
    expect(normalizeNewRun(answer({ startingCash: null })).startingCash).toBeNull();
    expect(normalizeNewRun(answer({ startingCash: '0.00' })).startingCash).toBe('0.00'); // a real zero the server gave is kept as it is
  });

  it.each([
    ['startingCash', 1000000],
    ['startingCash', '1000000'],
    ['startingCash', '-5.00'],
    ['startingCash', '1.000.000,00'],
    ['startedAt', 'yesterday'],
    ['startedAt', 17],
    ['rulesVersion', 5],
    ['rulesVersion', ''],
  ])('a present %s that is %j is refused (a bad figure is never shown)', (field, value) => {
    expect(() => normalizeNewRun(answer({ [field]: value }))).toThrow(TypeError);
  });

  it.each([[null], [undefined], ['run'], [[]], [42]])('a body that is %j is not a run', (body) => {
    expect(() => normalizeNewRun(body)).toThrow(TypeError);
  });

  it('drops everything it does not know (no invented cash, positions or performance travel on)', () => {
    const run = normalizeNewRun({ ...answer(), positions: [{ symbol: 'X' }], performance: { equity: '5.00' }, deletedOrders: 4, releasedCash: '9.00' });
    expect(Object.keys(run).sort()).toEqual(['accountId', 'paperRunId', 'previousPaperRunId', 'rulesVersion', 'startedAt', 'startingCash']);
  });
});

describe('normalizeAccountRunsView: the runs of GET /accounts/{accountId}', () => {
  const body = (runs) => ({ accountId: 1, label: 'Akun', status: 'ACTIVE', runs });
  it('keeps the identities and statuses, and the two instants when given; drops everything else (cash policy, versions, labels)', () => {
    const view = normalizeAccountRunsView(body([{ paperRunId: 1, status: 'ARCHIVED', startedAt: '2026-11-01T01:00:00Z', endedAt: '2026-11-30T01:00:00Z', rulesVersion: 'X', cashAvailabilityPolicy: 'SETTLED_ONLY' }, { paperRunId: 2, status: 'ACTIVE' }]));
    expect(view).toEqual({ accountId: 1, runs: [{ paperRunId: 1, status: 'ARCHIVED', startedAt: '2026-11-01T01:00:00Z', endedAt: '2026-11-30T01:00:00Z' }, { paperRunId: 2, status: 'ACTIVE', startedAt: null, endedAt: null }] });
  });
  it('refuses the WHOLE answer for a run listed twice, a status that is not ACTIVE or ARCHIVED, an id that is not a positive whole number, an instant that is not one, or runs that are not a list', () => {
    for (const runs of [[{ paperRunId: 1, status: 'ACTIVE' }, { paperRunId: 1, status: 'ARCHIVED' }], [{ paperRunId: 1, status: 'CLOSED' }], [{ paperRunId: 0, status: 'ACTIVE' }], [{ paperRunId: '1', status: 'ACTIVE' }], [{ paperRunId: 1, status: 'ACTIVE', startedAt: 'soon' }], [{ paperRunId: 1, status: 'ACTIVE', endedAt: 5 }], [null], 'x']) {
      expect(() => normalizeAccountRunsView(body(runs)), JSON.stringify(runs)).toThrow(TypeError);
    }
  });
  it('refuses a body that is not an account with a positive whole accountId', () => {
    for (const bad of [null, 'x', [], { runs: [] }, { accountId: 0, runs: [] }, { accountId: '1', runs: [] }]) expect(() => normalizeAccountRunsView(bad)).toThrow(TypeError);
  });
  it('names the account path in one place', () => {
    expect(accountPathOf(7)).toBe('/accounts/7');
  });
});
