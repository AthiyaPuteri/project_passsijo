/**
 * Safe active-run synchronization AFTER the server confirmed a new run (Batch 15c, task K; the Batch 15a audit §8 and §11). Pure coordination logic: it decides WHETHER and WHAT to change in the workspace, and applies a plan only to a workspace object it is
 * GIVEN. It imports no store, no hook and no service, and nothing in the application calls it: the real wiring is deferred, because wiring it to the real workspace store from a screen would make the mutation reachable from the customer runtime.
 *
 * The order, as the audit set it:
 *   1. the server confirmed a new run (a 201 or a receipt: the model's CREATED);
 *   2. the account's runs are read AGAIN (GET /accounts/{id}) and must show the new run and the replaced run ARCHIVED;
 *   3. only then is the new run selected in the workspace, and the run-scoped reads are asked again (the workspace generation goes up, which makes the read hooks drop what they had);
 *   4. the accounts list (GET /accounts, whose `activeRun` of that account is now old) is read again by the screen: that is a read the plan names and does not do.
 *
 * What it refuses to do, each with a reason and nothing changed:
 *  - the session changed since the attempt (a stale success is not applied after a logout or another login): SESSION_CHANGED;
 *  - the screen is on ANOTHER account now: the workspace of that account is not touched (ACCOUNT_CHANGED);
 *  - the runs read do not show what the receipt or the answer said (RUNS_NOT_VERIFIED): the new run is never selected on the strength of the POST alone, or on the strength of "another run is active";
 *  - the new run is already archived (a later reset replaced it): NEW_RUN_ALREADY_ARCHIVED, the screen should read the account again, not select it;
 *  - the user is looking at ANOTHER run than the one that was replaced (for instance an archived run on purpose): USER_VIEWING_OTHER_RUN. The new run is then offered (`offer`), never forced.
 *
 * @param {object} input
 * @param {{ authGeneration: number, accountId: number }} input.attempt the attempt that was confirmed
 * @param {{ accountId: number, previousPaperRunId: number, paperRunId: number }} input.run the new run the server confirmed
 * @param {{ accountId: number, runs: { paperRunId: number, status: string, startedAt?: string | null, endedAt?: string | null }[] } | null} input.accountRuns the account's runs read AFTER the confirmation
 * @param {{ authGeneration: number, accountId: number | null, runId: number | null }} input.current where the screen is NOW
 * @returns {{ apply: boolean, reason: string, accountId?: number, runs?: object[], selectRunId?: number, refresh?: string[], offer?: { selectRunId: number } }}
 */
export function planActiveRunSync({ attempt, run, accountRuns, current }) {
  if (!attempt || !run || !current) return { apply: false, reason: 'NOTHING_TO_SYNC' };
  if (current.authGeneration !== attempt.authGeneration) return { apply: false, reason: 'SESSION_CHANGED' };
  if (current.accountId !== attempt.accountId || current.accountId !== run.accountId) return { apply: false, reason: 'ACCOUNT_CHANGED' };
  if (!accountRuns || accountRuns.accountId !== run.accountId || !Array.isArray(accountRuns.runs)) return { apply: false, reason: 'RUNS_NOT_VERIFIED' };
  const created = accountRuns.runs.find((item) => item.paperRunId === run.paperRunId);
  const replaced = accountRuns.runs.find((item) => item.paperRunId === run.previousPaperRunId);
  if (!created || !replaced || replaced.status !== 'ARCHIVED') return { apply: false, reason: 'RUNS_NOT_VERIFIED' };
  if (created.status !== 'ACTIVE') return { apply: false, reason: 'NEW_RUN_ALREADY_ARCHIVED' };
  if (current.runId !== run.previousPaperRunId) return { apply: false, reason: 'USER_VIEWING_OTHER_RUN', offer: { selectRunId: run.paperRunId } };
  return {
    apply: true,
    reason: 'VERIFIED',
    accountId: run.accountId,
    runs: accountRuns.runs.map((item) => ({ paperRunId: item.paperRunId, status: item.status, startedAt: item.startedAt ?? undefined, endedAt: item.endedAt ?? undefined })),
    selectRunId: run.paperRunId,
    // What the screen asks again after the selection; the plan names them and requests nothing.
    refresh: ['accounts', 'cash', 'positions', 'performance', 'orders', 'dashboard'],
  };
}

/**
 * Applies a plan to a workspace object that has `setRuns(accountId, runs)` and `selectRun(runId)` (the workspace store's own actions; the caller passes the store, this file never imports it). Nothing happens for a plan that does not say `apply`.
 * The runs are handed over FIRST (the store only lets a run of the selected account be selected) and the new run is selected second; the selection raises the workspace generation, so reads of the old run are dropped by the read hook, not cleared here.
 * @returns {{ applied: boolean, reason: string }}
 */
export function applyRunSyncPlan(plan, workspace) {
  if (!plan || plan.apply !== true) return { applied: false, reason: plan?.reason ?? 'NO_PLAN' };
  if (!workspace || typeof workspace.setRuns !== 'function' || typeof workspace.selectRun !== 'function') return { applied: false, reason: 'NO_WORKSPACE' };
  if (workspace.setRuns(plan.accountId, plan.runs) !== true) return { applied: false, reason: 'ACCOUNT_NOT_SELECTED' };
  if (workspace.selectRun(plan.selectRunId) !== true) return { applied: false, reason: 'RUN_NOT_SELECTABLE' };
  return { applied: true, reason: 'APPLIED' };
}
