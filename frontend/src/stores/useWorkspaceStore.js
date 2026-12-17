import { create } from 'zustand';
import { useAuthStore } from './useAuthStore.js';

/**
 * Which account and which simulation run the signed-in user is looking at (FE guide §7.2).
 *
 * - In memory only, never persisted. A remembered choice would have to be validated against the server anyway.
 * - `generation` goes up whenever the visible context changes (another account, another run, the list replaced
 *   so that the selection changed, or everything cleared). Reads started under an older generation are dropped
 *   by the read hook (hooks/useReadResource.js).
 * - The selection can not become inconsistent: an account must be in the permitted list, and a run must belong to
 *   the selected account. Both actions refuse (return false) instead of guessing.
 * - No request is made here. The lists come from a screen that loaded them (Batch 9).
 *
 * What the contract says about runs (openapi.yaml): an Account carries `activeRun`, and the account detail adds
 * `runs` (all runs of that account). There is no run-list endpoint. So the known runs of the selected account are
 * its `activeRun` until the detail is loaded and handed to `setRuns`.
 *
 * ASUMSI: only the account fields below are kept (a UI-safe subset of Account).
 */

const ACCOUNT_FIELDS = Object.freeze(['accountId', 'label', 'mode', 'currency', 'status', 'activeRun']);
const RUN_FIELDS = Object.freeze(['paperRunId', 'runNumber', 'status', 'startedAt', 'endedAt', 'rulesVersion', 'cashAvailabilityPolicy']);

const isPositiveInteger = (value) => Number.isSafeInteger(value) && value > 0;

function pick(source, fields) {
  const result = {};
  for (const field of fields) if (source[field] !== undefined) result[field] = structuredClone(source[field]);
  return Object.freeze(result);
}

function toRun(run) {
  if (run === null || typeof run !== 'object' || !isPositiveInteger(run.paperRunId)) throw new TypeError('A run needs a positive whole paperRunId.');
  return pick(run, RUN_FIELDS);
}

function toAccount(account) {
  if (account === null || typeof account !== 'object' || !isPositiveInteger(account.accountId)) throw new TypeError('An account needs a positive whole accountId.');
  const safe = pick(account, ACCOUNT_FIELDS);
  return Object.freeze({ ...safe, ...(safe.activeRun ? { activeRun: toRun(safe.activeRun) } : {}) });
}

/** The runs known for an account before its detail is loaded: just the active one. */
const knownRunsOf = (account) => (account.activeRun ? [account.activeRun] : []);

const initialState = () => ({
  accounts: [],
  accountId: null,
  runs: [],
  runId: null,
  generation: 0,
});

export const useWorkspaceStore = create((set, get) => ({
  ...initialState(),

  /**
   * Store the accounts the user may use (the answer of GET /accounts).
   * The current selection is kept only if that account is still in the list; otherwise it is cleared.
   */
  setAccounts(accounts) {
    if (!Array.isArray(accounts)) throw new TypeError('accounts must be a list.');
    const safe = accounts.map(toAccount);
    if (new Set(safe.map((account) => account.accountId)).size !== safe.length) throw new TypeError('accounts must not repeat an accountId.');

    const state = get();
    const selected = safe.find((account) => account.accountId === state.accountId);
    if (selected) {
      // Same account: its runs stay, but the active run may have changed on the server; a run that is no longer
      // known is dropped from the selection.
      const runs = state.runs.length > 0 ? state.runs : knownRunsOf(selected);
      const stillKnown = runs.some((run) => run.paperRunId === state.runId);
      set({ accounts: safe, runs, runId: stillKnown ? state.runId : (selected.activeRun?.paperRunId ?? null), ...(stillKnown ? {} : { generation: state.generation + 1 }) });
      return;
    }
    if (state.accountId === null) {
      set({ accounts: safe });
      return;
    }
    set({ accounts: safe, accountId: null, runs: [], runId: null, generation: state.generation + 1 });
  },

  /**
   * Choose an account from the list. Its active run becomes the selected run.
   * @returns {boolean} false when the account is not in the permitted list (nothing changes)
   */
  selectAccount(accountId) {
    const state = get();
    const account = state.accounts.find((item) => item.accountId === accountId);
    if (!account) return false;
    if (state.accountId === accountId) return true; // already selected: no change, nothing is aborted
    set({ accountId, runs: knownRunsOf(account), runId: account.activeRun?.paperRunId ?? null, generation: state.generation + 1 });
    return true;
  },

  /**
   * Hand over the runs of the selected account (the `runs` of GET /accounts/{id}).
   * Ignored when `forAccountId` is no longer the selected account (a late answer for another account).
   * @returns {boolean} whether they were stored
   */
  setRuns(forAccountId, runs) {
    const state = get();
    if (state.accountId === null || state.accountId !== forAccountId) return false;
    if (!Array.isArray(runs)) throw new TypeError('runs must be a list.');
    const safe = runs.map(toRun);
    const stillKnown = safe.some((run) => run.paperRunId === state.runId);
    set({ runs: safe, ...(stillKnown ? {} : { runId: null, generation: state.generation + 1 }) });
    return true;
  },

  /**
   * Choose a run of the selected account (for example an archived run to view its history).
   * @returns {boolean} false when no account is selected or the run does not belong to it (nothing changes)
   */
  selectRun(runId) {
    const state = get();
    if (state.accountId === null || !state.runs.some((run) => run.paperRunId === runId)) return false;
    if (state.runId === runId) return true;
    set({ runId, generation: state.generation + 1 });
    return true;
  },

  /** Forget the whole workspace and invalidate everything in flight (sign-out, another user). */
  clearWorkspace() {
    set((state) => ({ ...initialState(), generation: state.generation + 1 }));
  },
}));

// A new or ended session means another user context: nothing of the previous workspace may stay.
useAuthStore.subscribe((state, previous) => {
  if (state.generation !== previous.generation) useWorkspaceStore.getState().clearWorkspace();
});

/** Test helper: back to the initial state (generation included). Not for application code. */
export function resetWorkspaceStoreForTests() {
  useWorkspaceStore.setState(initialState());
}
