import { AppError, ERROR_CODES } from '../../services/appError.js';
import { newIdempotencyKey } from '../../utils/idempotencyKey.js';
import { buildNewRunRequest } from '../../utils/newRunContract.js';
import {
  assessNewRun,
  classifyRunLookupFailure,
  createRunAttempt,
  decideRunRecovery,
  INITIAL_NEW_RUN,
  RUN_ELIGIBILITY,
  RUN_STATUS,
  transitionRun,
} from './newRunModel.js';
import { planActiveRunSync } from './runSync.js';

/**
 * Who owns a "Mulai run baru" attempt, and what the screen may show (Batch 15c). Plain JavaScript: no React, no store, no router, no storage. What it needs it is GIVEN:
 *  - `api.createRun` (services/runCreationApi.js), the only thing that sends;
 *  - `recovery` (services/runCreationRecoveryApi.js), reads only;
 *  - `readContext()` that reads the context NOW: `{ key, authGeneration, accountId, runId }` (newRunContext.js; tests build it by hand). `key` says which place the screen is in.
 *
 * The attempts live in a Map in memory, one per context key (session, account and the run to replace). Nothing is persisted: a reload loses every attempt and so the key of an uncertain one (SUB-04 / SUB-12 stay open). Unlike an order, a run can only be replaced once:
 * a new intent against a run that is already archived is refused by the server (PAPER_RUN_CLOSED), so a lost key does not start a second run; the controller still never makes a replacement key by itself.
 *
 * Rules (the same family as the submission and cancellation controllers, for a different operation):
 *  - one request at a time per context: `confirm`, `retry` and `recover` while one is running do nothing (the state is set before anything is awaited, so two clicks in the same tick send once);
 *  - `open(account, run)` only builds a DRAFT (CONFIRMING): the run the user SEES and a request for that run, frozen. It makes no key and sends nothing. `confirm()` makes ONE key for that intent and sends once;
 *  - `retry()` is the SAME intent (no payload; the attempt it holds, same key), and only where the model allows it (a request that never left, a 503 that made nothing, a 401). After a stored refusal (blocked, closed) it is refused: the way forward is `open` and
 *    `confirm` again, which makes a NEW key. Nothing is ever confirmed or sent by itself;
 *  - an OUTCOME_UNCERTAIN attempt blocks a new request in its context: no automatic retry and no new key. `recover()` is the ONLY way forward: an explicit, user-asked GET of the receipt of that key (and of the account's runs). It never sends a POST, never makes
 *    a key, and decides "created" only from a receipt (what the runs say alone is shown as an observation, never as the result);
 *  - an answer is applied to the attempt's own context, never to the context the screen is in now: `getState()` reads the CURRENT context only, so an answer for account A can never appear on account B;
 *  - when the authentication generation changes (logout, another session) every attempt is dropped: a state of another session is never shown, and a dropped unresolved attempt is counted in `lostOnSessionChange()`;
 *  - nothing is ever aborted here: leaving the page, switching account or unsubscribing stops the SCREEN from listening, not the server from working, and nothing marks an attempt as failed because of it. UI cleanup does not undo a run that was started.
 *  - the controller does NOT change the workspace (which run is selected): `syncPlan()` only says what the workspace may do once a run is confirmed (runSync.js); applying it is the caller's decision and is not wired to the application.
 *
 * @param {object} options
 * @param {{ createRun: (input: object) => Promise<{ run: object, replayed: boolean }> }} options.api
 * @param {{ getReceipt: (input: object) => Promise<object>, getRuns: (input: object) => Promise<object> }} [options.recovery] without it `recover()` does nothing (RECOVERY_NOT_CONFIGURED)
 * @param {() => { key: string, authGeneration: number, accountId: number | null, runId: number | null }} options.readContext
 * @param {() => string} [options.newKey] the key maker (tests give a fake one)
 */
export function createNewRunController({ api, recovery, readContext, newKey = newIdempotencyKey }) {
  if (!api || typeof api.createRun !== 'function') throw new TypeError('createNewRunController needs an api with createRun.');
  if (typeof readContext !== 'function') throw new TypeError('createNewRunController needs readContext.');

  const entries = new Map(); // contextKey -> state
  const listeners = new Set();
  let lost = 0;
  let listenerFailures = 0;

  // A listener (a screen) that throws must NEVER break the orchestration of a transaction: an exception here, before the first `await` of `send`, would leave the attempt in CREATING without a request ever sent. Each listener is isolated, and the failure is counted
  // (`listenerFailures()`), not hidden and not rethrown into the transaction (Batch 15d).
  const notify = () => {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        listenerFailures += 1;
      }
    }
  };
  const ownerOf = (state) => state.draft ?? state.attempt;
  const UNRESOLVED = [RUN_STATUS.CREATING, RUN_STATUS.OUTCOME_UNCERTAIN, RUN_STATUS.RECOVERING];

  /** Drops every entry of another authentication generation. */
  function prune() {
    const { authGeneration } = readContext();
    let changed = false;
    for (const [key, state] of entries) {
      const owner = ownerOf(state);
      if (owner && owner.authGeneration !== authGeneration) {
        if (UNRESOLVED.includes(state.status)) lost += 1;
        entries.delete(key);
        changed = true;
      }
    }
    if (changed) notify();
  }

  const currentState = (context) => entries.get(context.key) ?? INITIAL_NEW_RUN;

  /** An answer for an attempt: it is applied to that attempt's own entry, if the entry is still the attempt's and the session is the same. */
  function settle(attempt, event) {
    const entry = entries.get(attempt.contextKey);
    if (!entry || entry.attempt?.key !== attempt.key) return; // the entry is gone (session changed): the answer is dropped
    if (readContext().authGeneration !== attempt.authGeneration) {
      entries.delete(attempt.contextKey);
      lost += 1;
      notify();
      return;
    }
    const next = transitionRun(entry, event);
    if (next.ok) {
      entries.set(attempt.contextKey, next.state);
    } else {
      // The model refused the answer (for example an "answer" that is not the run of this attempt). The attempt must not stay in flight for ever, with no way out: DISMISS and RETRY are refused there and RECOVER needs UNCERTAIN. What can not be established is
      // UNCERTAIN, so the attempt becomes that (an unreadable answer), and its key is kept for an explicit recovery (Batch 15d).
      const fallback = unestablishedEvent(entry);
      const forced = fallback ? transitionRun(entry, fallback) : null;
      if (forced?.ok) entries.set(attempt.contextKey, forced.state);
    }
    notify();
  }

  /** The event that moves an in-flight attempt to OUTCOME_UNCERTAIN when its answer was refused. */
  function unestablishedEvent(entry) {
    const error = new AppError('The answer could not be accepted.', { code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
    if (entry.status === RUN_STATUS.CREATING) return { type: 'FAILED', error };
    if (entry.status === RUN_STATUS.RECOVERING) return { type: 'RECOVERY_FAILED', error };
    return null;
  }

  /** Why a state does not accept a new intent, or null. */
  function refusalFor(state) {
    if (state.status === RUN_STATUS.CREATING || state.status === RUN_STATUS.RECOVERING) return 'IN_FLIGHT';
    if (state.status === RUN_STATUS.OUTCOME_UNCERTAIN) return 'UNRESOLVED';
    if (state.status === RUN_STATUS.CREATED) return 'ALREADY_CREATED';
    return null;
  }

  /** CONFIRM or RETRY: set CREATING before the first await, then send once and settle on the attempt's own entry. */
  async function send(context, state, event, attempt) {
    const begun = transitionRun(state, event);
    if (!begun.ok) return { started: false, reason: begun.reason };
    entries.set(context.key, begun.state);
    notify();
    let answer;
    try {
      const done = await api.createRun({ request: attempt.request, idempotencyKey: attempt.key, generation: context.authGeneration });
      answer = { type: 'SUCCEEDED', run: done.run, replayed: done.replayed };
    } catch (error) {
      answer = { type: 'FAILED', error };
    }
    settle(attempt, answer);
    return { started: true };
  }

  return Object.freeze({
    /** The state of the context the screen is in NOW. */
    getState() {
      prune();
      return currentState(readContext());
    },

    /** Calls `listener` after any change. Returns the function that stops listening (unmounting does exactly this and nothing else). */
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    /** How many unresolved attempts were dropped because the session changed. Read AFTER a prune, so a session that has just changed is already counted (Batch 15d: it used to be counted only on the next call of another method). */
    lostOnSessionChange() {
      prune();
      return lost;
    },

    /** How many listeners threw while being told of a change (each was isolated: the transaction went on). */
    listenerFailures: () => listenerFailures,

    /**
     * The user asks to start a new run: builds the DRAFT of a NEW intent (CONFIRMING) from the account and run the screen shows, with the run to replace frozen. Nothing is sent and no key is made. Allowed from IDLE, REJECTED and AUTH_REQUIRED.
     * @param {{ accountId: number, status?: string }} account the account as the workspace holds it
     * @param {{ paperRunId: number, status?: string, startedAt?: string }} run the run on screen as the workspace holds it
     * @param {{ stale?: boolean }} [options] `stale: true` when the reading is known not to be current: the new run is then not offered
     * @returns {{ opened: boolean, reason?: string, assessment?: object }}
     */
    open(account, run, { stale = false } = {}) {
      prune();
      const context = readContext();
      const state = currentState(context);
      const blocked = refusalFor(state);
      if (blocked) return { opened: false, reason: blocked };
      if (state.status === RUN_STATUS.CONFIRMING) return { opened: false, reason: 'ALREADY_CONFIRMING' };
      const assessment = assessNewRun({ account, run, context: { accountId: context.accountId, runId: context.runId }, stale });
      if (assessment.verdict !== RUN_ELIGIBILITY.ELIGIBLE) return { opened: false, reason: assessment.reason, assessment };
      const built = buildNewRunRequest({ accountId: assessment.accountId, currentPaperRunId: assessment.currentPaperRunId });
      if (!built.ok) return { opened: false, reason: 'REQUEST_NOT_VALID', assessment };
      const draft = Object.freeze({ request: built.request, run: Object.freeze({ paperRunId: run.paperRunId, startedAt: run.startedAt ?? null }), assessment, authGeneration: context.authGeneration, contextKey: context.key });
      const next = transitionRun(state, { type: 'OPEN', draft });
      if (!next.ok) return { opened: false, reason: next.reason, assessment };
      entries.set(context.key, next.state);
      notify();
      return { opened: true, assessment };
    },

    /** The user went back from the confirmation. Nothing was sent. */
    close() {
      prune();
      const context = readContext();
      const next = transitionRun(currentState(context), { type: 'CLOSE' });
      if (!next.ok) return { done: false, reason: next.reason };
      entries.delete(context.key);
      notify();
      return { done: true };
    },

    /**
     * The user CONFIRMED: ONE new key for this intent, then one POST. Only from CONFIRMING. Two confirms in the same tick send once (the state is CREATING before the first await).
     * @returns {Promise<{ started: boolean, reason?: string }>} resolves when the attempt has an answer (the state is in `getState()` of its context)
     */
    async confirm() {
      prune();
      const context = readContext();
      const state = currentState(context);
      if (state.status === RUN_STATUS.CREATING || state.status === RUN_STATUS.RECOVERING) return { started: false, reason: 'IN_FLIGHT' };
      if (state.status !== RUN_STATUS.CONFIRMING) return { started: false, reason: 'NOT_CONFIRMING' };
      if (state.draft.contextKey !== context.key) return { started: false, reason: 'CONTEXT_MISMATCH' };
      let key;
      try {
        key = newKey();
      } catch {
        return { started: false, reason: 'SECURE_KEY_UNAVAILABLE' };
      }
      let attempt;
      try {
        attempt = createRunAttempt({ key, request: state.draft.request, context });
      } catch {
        return { started: false, reason: 'INVALID_ATTEMPT' };
      }
      return send(context, state, { type: 'CONFIRM', attempt }, attempt);
    },

    /** The SAME intent again, with the same key and the same request (no payload is taken). Only where the model allows it: AUTH_REQUIRED, or a rejection that made nothing (NOT_SENT, UNAVAILABLE_NOW). */
    async retry() {
      prune();
      const context = readContext();
      const state = currentState(context);
      if (state.status === RUN_STATUS.CREATING || state.status === RUN_STATUS.RECOVERING) return { started: false, reason: 'IN_FLIGHT' };
      const event = { type: 'RETRY', attempt: state.attempt };
      const allowed = transitionRun(state, event);
      if (!allowed.ok) return { started: false, reason: allowed.reason };
      return send(context, state, event, state.attempt);
    },

    /**
     * Asks the server what became of an OUTCOME_UNCERTAIN attempt: GET /requests/{its key}?operation=RESET_RUN and, if the receipt says the run was started, GET of the account's runs. Nothing is ever sent again and no key is made.
     * When there is NO receipt (404), the account's runs are read once more and what they say is kept as an OBSERVATION: the state stays OUTCOME_UNCERTAIN.
     * If the attempt (and so its key) is gone, there is nothing to ask and it fails closed (NO_ATTEMPT / NOT_UNCERTAIN): a replacement key is never made.
     * @returns {Promise<{ started: boolean, reason?: string }>}
     */
    async recover() {
      prune();
      if (!recovery) return { started: false, reason: 'RECOVERY_NOT_CONFIGURED' };
      const context = readContext();
      const state = currentState(context);
      if (state.status === RUN_STATUS.CREATING || state.status === RUN_STATUS.RECOVERING) return { started: false, reason: 'IN_FLIGHT' };
      const begun = transitionRun(state, { type: 'RECOVER' });
      if (!begun.ok) return { started: false, reason: state.attempt === null ? 'NO_ATTEMPT' : begun.reason };
      const { attempt } = state;
      entries.set(context.key, begun.state); // before the first await
      notify();

      let event;
      try {
        const receipt = await recovery.getReceipt({ key: attempt.key, request: attempt.request, generation: attempt.authGeneration });
        let lookup = null;
        if (receipt.outcome === 'COMPLETED') {
          try {
            lookup = { status: 'CONFIRMED', account: await recovery.getRuns({ request: attempt.request, generation: attempt.authGeneration }) };
          } catch (error) {
            lookup = { status: classifyRunLookupFailure(error) };
          }
        }
        event = { type: 'RECOVERED', result: decideRunRecovery({ receipt, lookup, request: attempt.request }) };
      } catch (error) {
        let lookup = null;
        if (error?.status === 404 && error?.code === 'REQUEST_NOT_FOUND') {
          try {
            lookup = { status: 'CONFIRMED', account: await recovery.getRuns({ request: attempt.request, generation: attempt.authGeneration }) };
          } catch {
            lookup = null; // an observation that could not be made is simply not there
          }
        }
        event = { type: 'RECOVERY_FAILED', error, lookup };
      }
      settle(attempt, event);
      return { started: true };
    },

    /**
     * After a confirmed CREATED: reads the account's runs AGAIN (GET only) and says whether the workspace may move to the new run (runSync.js). It changes NOTHING: no store, no selection. The verdict is for the caller, who decides; it is not wired to the app.
     * Only for a CREATED state of the context the screen is in now. With no recovery service it does nothing.
     * @returns {Promise<{ apply: boolean, reason: string }>} the plan (see planActiveRunSync)
     */
    async syncPlan() {
      prune();
      if (!recovery) return { apply: false, reason: 'RECOVERY_NOT_CONFIGURED' };
      const context = readContext();
      const state = currentState(context);
      if (state.status !== RUN_STATUS.CREATED || !state.attempt) return { apply: false, reason: 'NOT_CREATED' };
      const { attempt } = state;
      let accountRuns;
      try {
        accountRuns = await recovery.getRuns({ request: attempt.request, generation: attempt.authGeneration });
      } catch {
        return { apply: false, reason: 'RUNS_NOT_VERIFIED' };
      }
      // the screen may have moved while the read was on the wire: the plan is made against where the screen is NOW
      prune();
      return planActiveRunSync({ attempt, run: state.outcome.run, accountRuns, current: readContext() });
    },

    /** Leaves CREATED, REJECTED or AUTH_REQUIRED. Refused for CREATING, OUTCOME_UNCERTAIN and RECOVERING. */
    dismiss() {
      prune();
      const context = readContext();
      const next = transitionRun(currentState(context), { type: 'DISMISS' });
      if (!next.ok) return { done: false, reason: next.reason };
      entries.delete(context.key);
      notify();
      return { done: true };
    },
  });
}
