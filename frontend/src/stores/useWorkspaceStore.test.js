import { beforeEach, describe, expect, it } from 'vitest';
import { accounts as datasetAccounts, runs as datasetRuns } from '../mocks/data/index.js';
import { resetAuthStoreForTests, useAuthStore } from './useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { resetWorkspaceStoreForTests, useWorkspaceStore } from './useWorkspaceStore.js';

const ws = () => useWorkspaceStore.getState();
const accountA = structuredClone(datasetAccounts[0]); // account 1, active run 2 (the real dataset shape)
const accountB = { ...structuredClone(accountA), accountId: 2, label: 'Akun lain', activeRun: { paperRunId: 7, startedAt: '2026-12-02T02:00:00Z', rulesVersion: 'SIM-RULES-1.2', cashAvailabilityPolicy: 'T_PLUS_2' } };
const runs = structuredClone(datasetRuns);

beforeEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  localStorage.clear();
});

describe('initial state', () => {
  it('has no accounts, no selection and generation 0', () => {
    expect(ws()).toMatchObject({ accounts: [], accountId: null, runs: [], runId: null, generation: 0 });
  });
});

describe('selecting an account', () => {
  it('selects an account from the list and uses its active run', () => {
    ws().setAccounts([accountA, accountB]);
    expect(ws().selectAccount(1)).toBe(true);
    expect(ws()).toMatchObject({ accountId: 1, runId: 2, generation: 1 });
    expect(ws().runs.map((r) => r.paperRunId)).toEqual([2]);
  });

  it('refuses an account that is not in the list, and changes nothing', () => {
    ws().setAccounts([accountA]);
    expect(ws().selectAccount(99)).toBe(false);
    expect(ws().selectAccount('1')).toBe(false);
    expect(ws()).toMatchObject({ accountId: null, generation: 0 });
  });

  it('selecting the same account again changes nothing (reads are not aborted for nothing)', () => {
    ws().setAccounts([accountA]);
    ws().selectAccount(1);
    const generation = ws().generation;
    expect(ws().selectAccount(1)).toBe(true);
    expect(ws().generation).toBe(generation);
  });

  it('switching account replaces the run by the new account\'s run and raises the generation', () => {
    ws().setAccounts([accountA, accountB]);
    ws().selectAccount(1);
    const before = ws().generation;
    ws().selectAccount(2);
    expect(ws()).toMatchObject({ accountId: 2, runId: 7 });
    expect(ws().generation).toBe(before + 1);
    expect(ws().runs.map((r) => r.paperRunId)).toEqual([7]);
  });

  it('an account without an active run is selected with no run', () => {
    ws().setAccounts([{ accountId: 3, label: 'Tanpa run' }]);
    ws().selectAccount(3);
    expect(ws()).toMatchObject({ accountId: 3, runId: null, runs: [] });
  });
});

describe('selecting a run', () => {
  beforeEach(() => {
    ws().setAccounts([accountA]);
    ws().selectAccount(1);
    ws().setRuns(1, runs);
  });

  it('chooses a run that belongs to the selected account', () => {
    const before = ws().generation;
    expect(ws().selectRun(1)).toBe(true);
    expect(ws()).toMatchObject({ runId: 1, generation: before + 1 });
  });

  it('refuses a run of nobody, and a run when no account is selected', () => {
    const before = ws().generation;
    expect(ws().selectRun(99)).toBe(false);
    expect(ws()).toMatchObject({ runId: 2, generation: before });
    ws().clearWorkspace();
    expect(ws().selectRun(1)).toBe(false);
  });

  it('choosing the current run again changes nothing', () => {
    const before = ws().generation;
    expect(ws().selectRun(2)).toBe(true);
    expect(ws().generation).toBe(before);
  });

  it('the active run can not be left pointing at another account\'s run', () => {
    ws().setAccounts([accountA, accountB]);
    ws().selectAccount(2);
    expect(ws().selectRun(1)).toBe(false); // run 1 belongs to account 1
    expect(ws().runId).toBe(7);
  });
});

describe('setRuns', () => {
  it('ignores runs that were loaded for an account that is no longer selected', () => {
    ws().setAccounts([accountA, accountB]);
    ws().selectAccount(1);
    ws().selectAccount(2);
    expect(ws().setRuns(1, runs)).toBe(false);
    expect(ws().runs.map((r) => r.paperRunId)).toEqual([7]);
  });

  it('ignores runs when nothing is selected', () => {
    expect(ws().setRuns(1, runs)).toBe(false);
  });

  it('keeps the selected run when it is still among the runs, and drops it when it is not', () => {
    ws().setAccounts([accountA]);
    ws().selectAccount(1);
    const before = ws().generation;
    ws().setRuns(1, runs);
    expect(ws()).toMatchObject({ runId: 2, generation: before });
    ws().setRuns(1, [runs[0]]); // the run 2 is gone
    expect(ws()).toMatchObject({ runId: null, generation: before + 1 });
  });

  it('rejects a list that is not a list or holds a bad run', () => {
    ws().setAccounts([accountA]);
    ws().selectAccount(1);
    expect(() => ws().setRuns(1, 'x')).toThrow(TypeError);
    expect(() => ws().setRuns(1, [{ paperRunId: -1 }])).toThrow(TypeError);
  });
});

describe('setAccounts', () => {
  it('keeps the selection while the account is still permitted', () => {
    ws().setAccounts([accountA]);
    ws().selectAccount(1);
    const before = ws().generation;
    ws().setAccounts([accountA, accountB]);
    expect(ws()).toMatchObject({ accountId: 1, runId: 2, generation: before });
  });

  it('clears the selection and raises the generation when the account is no longer permitted', () => {
    ws().setAccounts([accountA]);
    ws().selectAccount(1);
    const before = ws().generation;
    ws().setAccounts([accountB]);
    expect(ws()).toMatchObject({ accountId: null, runId: null, runs: [], generation: before + 1 });
  });

  it('keeps only allowlisted account fields and rejects bad lists', () => {
    ws().setAccounts([{ ...accountA, ownerSecret: 'x' }]);
    expect(ws().accounts[0]).not.toHaveProperty('ownerSecret');
    expect(() => ws().setAccounts('x')).toThrow(TypeError);
    expect(() => ws().setAccounts([{ accountId: 0 }])).toThrow(TypeError);
    expect(() => ws().setAccounts([accountA, accountA])).toThrow(TypeError);
  });

  it('the list does not hold references to the input', () => {
    const input = structuredClone(accountA);
    ws().setAccounts([input]);
    input.label = 'changed';
    expect(ws().accounts[0].label).toBe(accountA.label);
  });
});

describe('invalidating the old context', () => {
  it('every change of account or run raises the generation; nothing lowers it', () => {
    const seen = [];
    useWorkspaceStore.subscribe((s) => seen.push(s.generation));
    ws().setAccounts([accountA, accountB]);
    ws().selectAccount(1);
    ws().setRuns(1, runs);
    ws().selectRun(1);
    ws().selectAccount(2);
    ws().clearWorkspace();
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(ws().generation).toBe(4);
  });

  it('clearWorkspace forgets everything and still raises the generation', () => {
    ws().setAccounts([accountA]);
    ws().selectAccount(1);
    const before = ws().generation;
    ws().clearWorkspace();
    expect(ws()).toMatchObject({ accounts: [], accountId: null, runId: null, runs: [], generation: before + 1 });
  });

  it('a sign-out (auth generation change) clears the workspace by itself', () => {
    ws().setAccounts([accountA]);
    ws().selectAccount(1);
    const before = ws().generation;
    useAuthStore.getState().clearSession();
    expect(ws()).toMatchObject({ accounts: [], accountId: null, generation: before + 1 });
  });

  it('so does a sign-in as someone else', () => {
    ws().setAccounts([accountA]);
    ws().selectAccount(1);
    useAuthStore.getState().setSession(sessionOf({ ...CUSTOMER, userId: 2 }));
    expect(ws().accountId).toBeNull();
  });
});

describe('persistence', () => {
  it('writes nothing to browser storage', () => {
    ws().setAccounts([accountA]);
    ws().selectAccount(1);
    ws().clearWorkspace();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(useWorkspaceStore.persist).toBeUndefined();
  });
});
