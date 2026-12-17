// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetWorkspaceStoreForTests, useWorkspaceStore } from '../../stores/useWorkspaceStore.js';
import { applyRunSyncPlan, planActiveRunSync } from './runSync.js';

/**
 * Active-run synchronization (Batch 15c, task K): the plan is pure; applying it is tested against the REAL workspace store, which is passed in as an argument (runSync.js imports no store, and nothing in the application calls it).
 */
const attempt = { authGeneration: 3, accountId: 1 };
const newRun = { accountId: 1, previousPaperRunId: 2, paperRunId: 3 };
const runs = (...items) => ({ accountId: 1, runs: items });
const verified = runs({ paperRunId: 1, status: 'ARCHIVED', startedAt: '2026-11-01T01:00:00Z', endedAt: '2026-11-30T01:00:00Z' }, { paperRunId: 2, status: 'ARCHIVED', startedAt: '2026-12-01T01:30:00Z', endedAt: '2026-12-17T05:00:00Z' }, { paperRunId: 3, status: 'ACTIVE', startedAt: '2026-12-17T05:00:00Z', endedAt: null });
const here = { authGeneration: 3, accountId: 1, runId: 2 };
const plan = (over = {}) => planActiveRunSync({ attempt, run: newRun, accountRuns: verified, current: here, ...over });

describe('planActiveRunSync: when the workspace may move to a CONFIRMED new run', () => {
  it('verified runs (the new run listed ACTIVE, the replaced run ARCHIVED), the same session, the same account, the screen still on the replaced run: apply, select the new run, name the reads to ask again', () => {
    const result = plan();
    expect(result).toMatchObject({ apply: true, reason: 'VERIFIED', accountId: 1, selectRunId: 3 });
    expect(result.runs.map((run) => run.paperRunId)).toEqual([1, 2, 3]);
    expect(result.refresh).toEqual(['accounts', 'cash', 'positions', 'performance', 'orders', 'dashboard']);
  });

  it('a stale success after a logout or another login is NOT applied (the session changed)', () => {
    expect(plan({ current: { ...here, authGeneration: 4 } })).toEqual({ apply: false, reason: 'SESSION_CHANGED' });
  });

  it('the screen is on ANOTHER account now: nothing is applied and that account\'s workspace is not touched', () => {
    expect(plan({ current: { ...here, accountId: 7, runId: 5 } })).toEqual({ apply: false, reason: 'ACCOUNT_CHANGED' });
  });

  it('the new run is not selected on the strength of the POST alone: runs that do not list it, or that still show the replaced run ACTIVE, give no plan', () => {
    expect(plan({ accountRuns: runs({ paperRunId: 2, status: 'ARCHIVED' }) })).toEqual({ apply: false, reason: 'RUNS_NOT_VERIFIED' });
    expect(plan({ accountRuns: runs({ paperRunId: 2, status: 'ACTIVE' }, { paperRunId: 3, status: 'ACTIVE' }) })).toEqual({ apply: false, reason: 'RUNS_NOT_VERIFIED' });
    expect(plan({ accountRuns: runs({ paperRunId: 3, status: 'ACTIVE' }) })).toEqual({ apply: false, reason: 'RUNS_NOT_VERIFIED' });
    expect(plan({ accountRuns: null })).toEqual({ apply: false, reason: 'RUNS_NOT_VERIFIED' });
    expect(plan({ accountRuns: { accountId: 7, runs: verified.runs } })).toEqual({ apply: false, reason: 'RUNS_NOT_VERIFIED' });
    expect(plan({ accountRuns: { accountId: 1, runs: 'x' } })).toEqual({ apply: false, reason: 'RUNS_NOT_VERIFIED' });
  });

  it('"another run is active" is not enough either: a different ACTIVE run that is not the confirmed one gives no plan', () => {
    expect(plan({ accountRuns: runs({ paperRunId: 2, status: 'ARCHIVED' }, { paperRunId: 9, status: 'ACTIVE' }) })).toEqual({ apply: false, reason: 'RUNS_NOT_VERIFIED' });
  });

  it('a new run that a LATER reset has already archived is not selected (read the account again instead)', () => {
    expect(plan({ accountRuns: runs({ paperRunId: 2, status: 'ARCHIVED' }, { paperRunId: 3, status: 'ARCHIVED' }, { paperRunId: 4, status: 'ACTIVE' }) })).toEqual({ apply: false, reason: 'NEW_RUN_ALREADY_ARCHIVED' });
  });

  it('a user looking at ANOTHER run on purpose (for instance an old archived one) is not moved: the new run is only offered', () => {
    expect(plan({ current: { ...here, runId: 1 } })).toEqual({ apply: false, reason: 'USER_VIEWING_OTHER_RUN', offer: { selectRunId: 3 } });
  });

  it('nothing to sync without an attempt, a run or a place', () => {
    expect(planActiveRunSync({})).toEqual({ apply: false, reason: 'NOTHING_TO_SYNC' });
    expect(planActiveRunSync({ attempt, run: newRun, accountRuns: verified })).toEqual({ apply: false, reason: 'NOTHING_TO_SYNC' });
  });

  it('is pure: it changes nothing it is given', () => {
    const frozen = JSON.stringify({ attempt, newRun, verified, here });
    plan();
    expect(JSON.stringify({ attempt, newRun, verified, here })).toBe(frozen);
  });
});

describe('applyRunSyncPlan against the REAL workspace store (an isolated test: nothing in the application calls it)', () => {
  beforeEach(() => {
    resetWorkspaceStoreForTests();
    const store = useWorkspaceStore.getState();
    store.setAccounts([
      { accountId: 1, label: 'Akun A', mode: 'PAPER', currency: 'IDR', status: 'ACTIVE', activeRun: { paperRunId: 2, status: 'ACTIVE', startedAt: '2026-12-01T01:30:00Z' } },
      { accountId: 7, label: 'Akun B', mode: 'PAPER', currency: 'IDR', status: 'ACTIVE', activeRun: { paperRunId: 5, status: 'ACTIVE', startedAt: '2026-12-02T01:30:00Z' } },
    ]);
    store.selectAccount(1);
    store.setRuns(1, [{ paperRunId: 1, status: 'ARCHIVED' }, { paperRunId: 2, status: 'ACTIVE', startedAt: '2026-12-01T01:30:00Z' }]);
    store.selectRun(2);
  });

  it('hands over the runs, selects the NEW run, and raises the workspace generation (so the read hooks drop the reads of the old run)', () => {
    const before = useWorkspaceStore.getState();
    expect(before).toMatchObject({ accountId: 1, runId: 2 });
    const result = applyRunSyncPlan(plan(), useWorkspaceStore.getState());
    expect(result).toEqual({ applied: true, reason: 'APPLIED' });
    const after = useWorkspaceStore.getState();
    expect(after.runId).toBe(3);
    expect(after.runs.map((run) => [run.paperRunId, run.status])).toEqual([[1, 'ARCHIVED'], [2, 'ARCHIVED'], [3, 'ACTIVE']]);
    expect(after.generation).toBeGreaterThan(before.generation);
  });

  it('does not touch another account\'s workspace: account B keeps its active run and its place', () => {
    applyRunSyncPlan(plan(), useWorkspaceStore.getState());
    const state = useWorkspaceStore.getState();
    expect(state.accounts.find((account) => account.accountId === 7).activeRun.paperRunId).toBe(5);
    useWorkspaceStore.getState().selectAccount(7);
    expect(useWorkspaceStore.getState()).toMatchObject({ accountId: 7, runId: 5 });
  });

  it('the accounts list keeps its old `activeRun` for the account until GET /accounts is read again: that read is named in the plan (`refresh: accounts`), not done here', () => {
    applyRunSyncPlan(plan(), useWorkspaceStore.getState());
    expect(useWorkspaceStore.getState().accounts.find((account) => account.accountId === 1).activeRun.paperRunId).toBe(2);
    expect(plan().refresh).toContain('accounts');
  });

  it('a plan that does not say apply changes NOTHING: no selection, no generation', () => {
    const before = useWorkspaceStore.getState();
    for (const refused of [plan({ current: { ...here, authGeneration: 9 } }), plan({ accountRuns: null }), plan({ current: { ...here, runId: 1 } })]) {
      expect(applyRunSyncPlan(refused, useWorkspaceStore.getState()).applied).toBe(false);
    }
    const after = useWorkspaceStore.getState();
    expect(after.runId).toBe(before.runId);
    expect(after.generation).toBe(before.generation);
  });

  it('refuses when the store has another account selected (a late success is not applied over another account)', () => {
    useWorkspaceStore.getState().selectAccount(7);
    const generation = useWorkspaceStore.getState().generation;
    expect(applyRunSyncPlan(plan(), useWorkspaceStore.getState())).toEqual({ applied: false, reason: 'ACCOUNT_NOT_SELECTED' });
    expect(useWorkspaceStore.getState()).toMatchObject({ accountId: 7, runId: 5, generation });
  });

  it('needs a workspace with the two actions; null plans and missing workspaces apply nothing', () => {
    expect(applyRunSyncPlan(null, {})).toEqual({ applied: false, reason: 'NO_PLAN' });
    expect(applyRunSyncPlan(plan(), null)).toEqual({ applied: false, reason: 'NO_WORKSPACE' });
    expect(applyRunSyncPlan(plan(), { setRuns: vi.fn() })).toEqual({ applied: false, reason: 'NO_WORKSPACE' });
    const select = vi.fn();
    expect(applyRunSyncPlan(plan(), { setRuns: () => true, selectRun: select }).reason).toBe('RUN_NOT_SELECTABLE');
    expect(select).toHaveBeenCalledWith(3);
  });
});
