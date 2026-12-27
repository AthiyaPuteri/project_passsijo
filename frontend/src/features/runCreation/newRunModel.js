import { AppError, ERROR_CODES } from '../../services/appError.js';
import { isIdempotencyKey } from '../../utils/idempotencyKey.js';
import { isNewRunRequest, newRunFingerprintOf } from '../../utils/newRunContract.js';

/**
 * The pure model of ONE "Mulai run baru" (Batch 15c): whether the app may OFFER it, the attempt, the states it goes through, and how an answer or a failure is classified. No React, no store, no clock, no network, no storage, no random.
 * Contract: backend/docs/openapi.yaml (read only), POST /accounts/{accountId}/runs, GET /requests/{key}?operation=RESET_RUN, GET /accounts/{accountId}; docs/batches/batch-15-cancellation-reset.md holds the evidence per rule (the Batch 15a audit, §7-§9).
 *
 * WHAT THE CONTRACT DOES AND DOES NOT SAY (so what this model must not claim):
 * - There is ONE operation: it archives the current run (its history stays) and starts a new one. Nothing is deleted; there is no in-place reset, no "close" and no "switch". The words are "Mulai run baru".
 * - A 201 carries the new run. The new run id, `startedAt`, `rulesVersion` and `startingCash` come from the SERVER; this model makes none, and a figure the answer lacks is null, never 0.
 * - RUN_RESET_BLOCKED (409) is stored for the key. The OpenAPI says only that its `details` "lists them" (open orders, reservations, unsettled trades, pending transfers); the shared error normalizer drops the entries the backend sends (`[{ blocker, count }]`
 *   are neither field errors nor primitives), so NO count or name reaches the screen and none is made up (finding RUN-11). The refusal is shown in generic words, from the contract's own sentence.
 * - A blocked or closed answer is stored: sending the same key again can only bring the same answer. After the user has dealt with the blockers, the way forward is a NEW intent with a NEW key (CONFIRM), never a retry.
 * - CREATED means the server confirmed a new run (a 201, or a receipt that says so). It is never inferred from the screen showing another run, from navigation, or from an account read alone.
 *
 * Three things are kept apart (as in the submission and cancellation models):
 * - the ATTEMPT: its Idempotency-Key, the exact request (account and the run to replace) and the context it was made in. It never changes once made;
 * - the STATE: IDLE, CONFIRMING, CREATING, CREATED, REJECTED, AUTH_REQUIRED, OUTCOME_UNCERTAIN or RECOVERING;
 * - the CONTEXT: what the screen shows now (newRunController.js).
 *
 * INTENT: a key belongs to an INTENT, never to a payload (SUB-15). CONFIRM is always a NEW intent and needs a key that is not the key of the attempt before; RETRY is the SAME intent (the attempt it already has, unchanged) and exists only where sending the same key
 * again can make sense. Recovery (RECOVER) is an explicit, user-asked READ; nothing here sends a POST again, makes a key, or decides success from the account's runs alone.
 */
export const RUN_STATUS = Object.freeze({
  IDLE: 'IDLE',
  CONFIRMING: 'CONFIRMING',
  CREATING: 'CREATING',
  CREATED: 'CREATED',
  REJECTED: 'REJECTED',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  OUTCOME_UNCERTAIN: 'OUTCOME_UNCERTAIN',
  RECOVERING: 'RECOVERING',
});

export const INITIAL_NEW_RUN = Object.freeze({ status: RUN_STATUS.IDLE, draft: null, attempt: null, outcome: null, recoveries: 0 });

/** The rejected categories after which the SAME intent may be sent again with the SAME key: the request never left, or the server said it was not available and made nothing. Stored refusals (BLOCKED, RUN_CLOSED, ACCOUNT_NOT_ACTIVE, KEY_CONFLICT) give the same answer again, so they are not offered. */
export const RETRYABLE_RUN_REJECTIONS = Object.freeze(['NOT_SENT', 'UNAVAILABLE_NOW']);

// ---------------------------------------------------------------------------------------------------------------- eligibility

export const RUN_ELIGIBILITY = Object.freeze({ ELIGIBLE: 'ELIGIBLE', INELIGIBLE: 'INELIGIBLE', UNKNOWN: 'UNKNOWN', UNVERIFIED: 'UNVERIFIED' });

/**
 * Whether the app may OFFER "Mulai run baru". Advisory only: the server decides, and there is no endpoint that tells beforehand whether the run is blocked (so a blocker is only ever learned from the refusal).
 *  - ELIGIBLE    the account and the run on screen are known, the run on screen is the account's ACTIVE run (status ACTIVE), and the account is not known to be inactive. Carries the run to replace (`currentPaperRunId`).
 *  - INELIGIBLE  a known reason not to offer: the run is another than the one in the context, it is ARCHIVED (it has already been replaced), or the account is known not to be ACTIVE.
 *  - UNKNOWN     the app can not tell: no account or run on screen.
 *  - UNVERIFIED  it could be fine, but the status of the run is not known (never assumed ACTIVE), or the data is marked stale.
 *
 * @param {object} input
 * @param {{ accountId: number, status?: string } | null} input.account the account on screen (workspace account)
 * @param {{ paperRunId: number, status?: string, startedAt?: string } | null} input.run the run on screen (workspace run)
 * @param {{ accountId: number | null, runId: number | null }} input.context
 * @param {boolean} [input.stale]
 * @returns {{ verdict: string, reason: string, advisory: true, currentPaperRunId?: number, accountId?: number }}
 */
export function assessNewRun({ account, run, context, stale = false } = {}) {
  const result = (verdict, reason, extra = {}) => ({ verdict, reason, advisory: true, ...extra });
  if (!context || !Number.isSafeInteger(context.accountId) || !Number.isSafeInteger(context.runId)) return result(RUN_ELIGIBILITY.UNKNOWN, 'NO_CONTEXT');
  if (account === null || typeof account !== 'object' || run === null || typeof run !== 'object') return result(RUN_ELIGIBILITY.UNKNOWN, 'NO_RUN');
  if (account.accountId !== context.accountId || run.paperRunId !== context.runId) return result(RUN_ELIGIBILITY.INELIGIBLE, 'OTHER_CONTEXT');
  if (run.status === 'ARCHIVED') return result(RUN_ELIGIBILITY.INELIGIBLE, 'RUN_ARCHIVED');
  if (typeof account.status === 'string' && account.status !== 'ACTIVE') return result(RUN_ELIGIBILITY.INELIGIBLE, 'ACCOUNT_NOT_ACTIVE');
  if (run.status !== 'ACTIVE') return result(RUN_ELIGIBILITY.UNVERIFIED, 'RUN_STATUS_UNKNOWN');
  if (stale === true) return result(RUN_ELIGIBILITY.UNVERIFIED, 'STALE');
  return result(RUN_ELIGIBILITY.ELIGIBLE, 'ACTIVE_RUN_ON_SCREEN', { accountId: account.accountId, currentPaperRunId: run.paperRunId });
}

// ---------------------------------------------------------------------------------------------------------------- attempt

/**
 * One attempt. Throws when the key is not a UUID, the request is not a new-run request, or the request is not for the account and run of the context (an attempt can not be bound to a place it is not for).
 * @param {object} input
 * @param {string} input.key the Idempotency-Key (made by the caller with utils/idempotencyKey.js, once per confirmed intent)
 * @param {object} input.request a new-run request
 * @param {{ key: string, authGeneration: number, accountId: number | null, runId: number | null }} input.context
 */
export function createRunAttempt({ key, request, context }) {
  if (!isIdempotencyKey(key)) throw new TypeError('An attempt needs an Idempotency-Key that is a UUID.');
  if (!isNewRunRequest(request)) throw new TypeError('An attempt needs a new-run request.');
  if (!context || typeof context.key !== 'string' || !Number.isInteger(context.authGeneration)) throw new TypeError('An attempt needs its context.');
  if (context.accountId !== request.accountId || context.runId !== request.currentPaperRunId) throw new TypeError('The request is not for the account and run of the context.');
  return Object.freeze({
    key,
    request,
    fingerprint: newRunFingerprintOf(request),
    contextKey: context.key,
    authGeneration: context.authGeneration,
    accountId: context.accountId,
    runId: context.runId,
  });
}

// ---------------------------------------------------------------------------------------------------------------- classification

// The codes the OpenAPI names for the new run (409 Conflict: RUN_RESET_BLOCKED, PAPER_RUN_CLOSED; the Idempotency-Key text: IDEMPOTENCY_KEY_REUSED, REQUEST_IN_PROGRESS, OUTCOME_UNCONFIRMED) and the service-unavailable codes of its ServiceUnavailable response.
// A code only the backend source shows (ACCOUNT_NOT_ACTIVE, ACCOUNT_NOT_FOUND, PAPER_RUN_NOT_FOUND, SIMULATION_RULES_MISSING) is marked and still only used to classify.
const CONFLICT = new Map([
  ['RUN_RESET_BLOCKED', 'BLOCKED'],
  ['PAPER_RUN_CLOSED', 'RUN_CLOSED'],
  ['IDEMPOTENCY_KEY_REUSED', 'KEY_CONFLICT'],
  ['ACCOUNT_NOT_ACTIVE', 'ACCOUNT_NOT_ACTIVE'], // backend source only (runContext.js)
]);
const NOT_FOUND = new Set(['ACCOUNT_NOT_FOUND', 'PAPER_RUN_NOT_FOUND']); // backend source only
const UNAVAILABLE_NOW = new Set(['DATABASE_BUSY', 'SERVICE_UNAVAILABLE', 'SIMULATION_RULES_MISSING']); // SIMULATION_RULES_MISSING: backend source only
const UNCERTAIN_REASON = new Map([
  [ERROR_CODES.REQUEST_TIMEOUT, 'TIMEOUT'],
  [ERROR_CODES.NETWORK_ERROR, 'NETWORK'],
  [ERROR_CODES.REQUEST_ABORTED, 'ABORTED'],
  [ERROR_CODES.INVALID_RESPONSE, 'UNREADABLE_RESPONSE'],
  ['OUTCOME_UNCONFIRMED', 'OUTCOME_UNCONFIRMED'],
  ['REQUEST_IN_PROGRESS', 'IN_PROGRESS'],
]);

const rejected = (category, code, error) => ({ kind: 'REJECTED', category, code, status: error.status ?? null, requestId: error.requestId ?? null, retryAfterSeconds: error.retryAfterSeconds ?? null });
const uncertain = (reason, code, error) => ({ kind: 'OUTCOME_UNCERTAIN', reason, code, status: error?.status ?? null, requestId: error?.requestId ?? null, retryAfterSeconds: error?.retryAfterSeconds ?? null });

/**
 * What a failed POST /accounts/{id}/runs means, as data only: the screen's words are the presentation's. The raw server message is NOT part of the result, and neither is anything of the error's `details`: the blockers of a RUN_RESET_BLOCKED are not readable
 * (RUN-11) and are not guessed. Anything not listed is OUTCOME_UNCERTAIN ('UNRECOGNIZED'): an unfamiliar answer is never turned into a definite failure, and nothing is called "created" or "not created" from a failure.
 * @param {unknown} error what the service threw
 */
export function classifyRunFailure(error) {
  if (!(error instanceof AppError)) return uncertain('UNRECOGNIZED', null, null);
  const { status, code } = error;
  if (error.outcomeUncertain === true) return uncertain(UNCERTAIN_REASON.get(code) ?? 'UNRECOGNIZED', code, error);
  // The request never left (a bad request caught before it was sent, or a context that changed before it was sent): nothing was made.
  if (status === null && (code === ERROR_CODES.INVALID_REQUEST || code === ERROR_CODES.REQUEST_ABORTED)) return rejected('NOT_SENT', code, error);
  if (status === 401) return { kind: 'AUTH_REQUIRED', code, status, requestId: error.requestId ?? null, retryAfterSeconds: null };
  if (status === 400) return rejected('INPUT', code, error);
  if (status === 404 && NOT_FOUND.has(code)) return rejected('NOT_FOUND', code, error);
  if (status === 409 && CONFLICT.has(code)) return rejected(CONFLICT.get(code), code, error);
  if (status === 429 || (status === 503 && UNAVAILABLE_NOW.has(code))) return rejected('UNAVAILABLE_NOW', code, error); // 429: refused before the route, so nothing was made
  return uncertain('UNRECOGNIZED', code ?? null, error);
}

/**
 * What a failed GET /requests/{key} means: ALWAYS OUTCOME_UNCERTAIN (a failed check proves nothing about the run), with the reason as data. A 404 is 'RECEIPT_NOT_FOUND': not a failure of the request (a request still running has no receipt yet, and a refusal the server
 * does not store has none).
 */
export function classifyRunRecoveryFailure(error) {
  if (!(error instanceof AppError)) return uncertain('UNRECOGNIZED', null, null);
  const { status, code } = error;
  if (status === 401) return uncertain('RECOVERY_AUTH_REQUIRED', code, error);
  if (status === 404 && code === 'REQUEST_NOT_FOUND') return uncertain('RECEIPT_NOT_FOUND', code, error);
  if (code === ERROR_CODES.INVALID_RESPONSE) return uncertain('RECEIPT_UNREADABLE', code, error);
  if (code === ERROR_CODES.REQUEST_TIMEOUT) return uncertain('TIMEOUT', code, error);
  if (code === ERROR_CODES.NETWORK_ERROR) return uncertain('NETWORK', code, error);
  if (code === ERROR_CODES.REQUEST_ABORTED) return uncertain('ABORTED', code, error);
  if (status !== null && status >= 500 && status <= 599) return uncertain('SERVER_UNAVAILABLE', code ?? null, error);
  return uncertain('UNRECOGNIZED', code ?? null, error);
}

/** How the read of the account's runs failed: 'MISSING' (404), 'MISMATCH' (an answer that is not the account asked for, or not readable), or 'FAILED' (anything else: it says nothing about the run). */
export function classifyRunLookupFailure(error) {
  if (error instanceof AppError && error.status === 404) return 'MISSING';
  if (error instanceof AppError && error.code === ERROR_CODES.INVALID_RESPONSE) return 'MISMATCH';
  return 'FAILED';
}

/** What the account's runs said when they were read WITHOUT a receipt: a fact to show, never a verdict about the request. Only identities and statuses, never a figure. */
export function observationOfRuns(account, request) {
  const runs = Array.isArray(account?.runs) ? account.runs : [];
  const active = runs.find((run) => run.status === 'ACTIVE') ?? null;
  const replaced = runs.find((run) => run.paperRunId === request.currentPaperRunId) ?? null;
  return Object.freeze({ activeRunId: active ? active.paperRunId : null, replacedRunStatus: replaced ? replaced.status : null, runCount: runs.length });
}

/**
 * The result of a recovery, from a verified receipt and the read of the account's runs. Pure.
 *
 * Only the RECEIPT can say that THIS request started the new run. A receipt COMPLETED is the server's own record that the request with this key was done; then the account's runs are read to show it, and they must agree: the new run is listed and the run
 * that was replaced is ARCHIVED. What the runs say WITHOUT such a receipt is only an observation: another run being active now proves nothing about this request (another tab, another device, or another request may have started it).
 *
 * @param {object} input
 * @param {{ outcome: 'COMPLETED', run: object } | { outcome: 'REJECTED', httpStatus: number, code: string } | null} [input.receipt]
 * @param {{ status: 'CONFIRMED', account: { accountId: number, runs: object[] } } | { status: 'MISSING' | 'MISMATCH' | 'FAILED' } | null} [input.lookup]
 * @param {object | null} [input.failure] when there is no receipt: the classified failure of reading it
 * @param {object | null} [input.request] the new-run request (needed to read the runs)
 */
export function decideRunRecovery({ receipt = null, lookup = null, failure = null, request = null } = {}) {
  if (receipt === null) {
    const base = failure ?? uncertain('RECEIPT_UNREADABLE', null, null);
    return lookup?.status === 'CONFIRMED' && request ? { ...base, observation: observationOfRuns(lookup.account, request) } : base;
  }
  if (receipt.outcome === 'REJECTED') {
    const refusal = classifyRunFailure(new AppError('stored refusal', { status: receipt.httpStatus, code: receipt.code }));
    return refusal.kind === 'REJECTED' ? { ...refusal, source: 'RECEIPT' } : uncertain('UNRECOGNIZED', receipt.code ?? null, null);
  }
  if (receipt.outcome !== 'COMPLETED' || !receipt.run || !Number.isSafeInteger(receipt.run.paperRunId)) return uncertain('RECEIPT_UNREADABLE', null, null);
  const status = lookup?.status ?? 'FAILED';
  if (status === 'MISSING') return uncertain('RECEIPT_ACCOUNT_MISSING', null, null);
  if (status === 'MISMATCH') return uncertain('RECEIPT_ACCOUNT_MISMATCH', null, null);
  if (status === 'CONFIRMED' && lookup.account) {
    const runs = lookup.account.runs;
    const created = runs.find((run) => run.paperRunId === receipt.run.paperRunId);
    const replaced = runs.find((run) => run.paperRunId === receipt.run.previousPaperRunId);
    // A run that was replaced stays ARCHIVED and the new run is listed (it may itself be archived by a LATER reset: that is not a contradiction). If not, the two answers contradict each other and nothing is decided from either.
    if (!created || !replaced || replaced.status !== 'ARCHIVED') {
      return { ...uncertain('RECEIPT_ACCOUNT_CONTRADICTS', null, null), observation: observationOfRuns(lookup.account, { currentPaperRunId: receipt.run.previousPaperRunId }) };
    }
    return { kind: 'CREATED', run: receipt.run, source: 'RECEIPT_AND_ACCOUNT', lookup: 'CONFIRMED', account: lookup.account };
  }
  // The receipt alone is the server's own record that the run was started; a read that failed to answer does not undo it.
  return { kind: 'CREATED', run: receipt.run, source: 'RECEIPT', lookup: 'UNAVAILABLE', account: null };
}

// ---------------------------------------------------------------------------------------------------------------- state machine

const invalid = (state, event, reason) => ({ ok: false, reason, from: state.status, event: event?.type ?? null });
const done = (state) => ({ ok: true, state: Object.freeze(state) });
const validAttempt = (attempt) => Boolean(attempt) && isIdempotencyKey(attempt.key) && isNewRunRequest(attempt.request) && attempt.fingerprint === newRunFingerprintOf(attempt.request);
const validDraft = (draft) => Boolean(draft) && isNewRunRequest(draft.request) && draft.run && draft.run.paperRunId === draft.request.currentPaperRunId;
const isCreatedRun = (run, attempt) => Boolean(run) && Boolean(attempt) && run.accountId === attempt.request.accountId && run.previousPaperRunId === attempt.request.currentPaperRunId
  && Number.isSafeInteger(run.paperRunId) && run.paperRunId !== run.previousPaperRunId;

/**
 * The only way a state changes. Returns `{ ok: true, state }` or `{ ok: false, reason, from, event }` (the old state stays the caller's).
 *
 * Events:
 *   OPEN { draft }        the user asks to start a new run: IDLE, REJECTED or AUTH_REQUIRED -> CONFIRMING. The draft holds the run as the user SEES it and the request built from it (the run to replace frozen). No key exists yet.
 *                         After a refusal that said the run is CLOSED, the same run can not be targeted again (it has been replaced): the draft must be for another run.
 *   CLOSE                 CONFIRMING -> IDLE (the user went back). Nothing was sent, so nothing is lost.
 *   CONFIRM { attempt }   CONFIRMING -> CREATING, a NEW intent: the attempt must be for the draft's request and its key must NOT be the key of the attempt before (even for an identical request).
 *   RETRY { attempt }     the SAME intent: AUTH_REQUIRED, or REJECTED of a retryable category -> CREATING, with exactly the attempt the state holds. Never after BLOCKED, RUN_CLOSED, ACCOUNT_NOT_ACTIVE or KEY_CONFLICT.
 *   SUCCEEDED { run, replayed }   CREATING -> CREATED (only a new run of this attempt: its account, the run it replaced, a different new run)
 *   FAILED { error }      CREATING -> REJECTED | AUTH_REQUIRED | OUTCOME_UNCERTAIN (classifyRunFailure)
 *   RECOVER               OUTCOME_UNCERTAIN -> RECOVERING (counts the check). Nothing else can start a recovery.
 *   RECOVERED { result }  RECOVERING -> CREATED | REJECTED | OUTCOME_UNCERTAIN (decideRunRecovery)
 *   RECOVERY_FAILED { error, lookup }  RECOVERING -> OUTCOME_UNCERTAIN (classifyRunRecoveryFailure; `lookup` may add an observation)
 *   DISMISS               CREATED, REJECTED or AUTH_REQUIRED -> IDLE. Not from CREATING, OUTCOME_UNCERTAIN or RECOVERING: the run may have been started on the server and its key must not be thrown away.
 * @param {{ status: string, draft: object | null, attempt: object | null, outcome: object | null, recoveries: number }} state
 * @param {{ type: string }} event
 */
export function transitionRun(state, event) {
  const S = RUN_STATUS;
  switch (event?.type) {
    case 'OPEN': {
      if (![S.IDLE, S.REJECTED, S.AUTH_REQUIRED].includes(state.status)) return invalid(state, event, 'OPEN_NOT_ALLOWED_HERE');
      if (!validDraft(event.draft)) return invalid(state, event, 'DRAFT_NOT_VALID');
      if (state.status === S.REJECTED && state.outcome?.category === 'RUN_CLOSED' && state.attempt && state.attempt.request.currentPaperRunId === event.draft.request.currentPaperRunId) {
        return invalid(state, event, 'CLOSED_RUN_CAN_NOT_BE_REPLACED_AGAIN');
      }
      // The attempt before (if any) is kept so that the next CONFIRM can be held to a NEW key; it is never sent again from here.
      return done({ status: S.CONFIRMING, draft: event.draft, attempt: state.attempt, outcome: null, recoveries: 0 });
    }
    case 'CLOSE':
      if (state.status !== S.CONFIRMING) return invalid(state, event, 'NOT_CONFIRMING');
      return done(INITIAL_NEW_RUN);
    case 'CONFIRM': {
      if (state.status !== S.CONFIRMING) return invalid(state, event, 'NOT_CONFIRMING');
      const { attempt } = event;
      if (!validAttempt(attempt)) return invalid(state, event, 'ATTEMPT_NOT_VALID');
      if (newRunFingerprintOf(state.draft.request) !== attempt.fingerprint) return invalid(state, event, 'ATTEMPT_NOT_FOR_DRAFT');
      if (state.attempt && state.attempt.key === attempt.key) return invalid(state, event, 'NEW_INTENT_NEEDS_NEW_KEY');
      return done({ status: S.CREATING, draft: null, attempt, outcome: null, recoveries: 0 });
    }
    case 'RETRY': {
      const retryable = state.status === S.AUTH_REQUIRED || (state.status === S.REJECTED && RETRYABLE_RUN_REJECTIONS.includes(state.outcome?.category));
      if (!retryable) return invalid(state, event, 'RETRY_NOT_ALLOWED_HERE');
      const { attempt } = event;
      if (!validAttempt(attempt) || !state.attempt || attempt.key !== state.attempt.key || attempt.fingerprint !== state.attempt.fingerprint) return invalid(state, event, 'RETRY_MUST_REUSE_ATTEMPT');
      return done({ status: S.CREATING, draft: null, attempt: state.attempt, outcome: null, recoveries: 0 });
    }
    case 'SUCCEEDED': {
      if (state.status !== S.CREATING) return invalid(state, event, 'NOT_CREATING');
      if (!isCreatedRun(event.run, state.attempt)) return invalid(state, event, 'NOT_THE_NEW_RUN');
      return done({ ...state, status: S.CREATED, outcome: { kind: 'CREATED', run: event.run, replayed: event.replayed === true } });
    }
    case 'FAILED': {
      if (state.status !== S.CREATING) return invalid(state, event, 'NOT_CREATING');
      const outcome = classifyRunFailure(event.error);
      return done({ ...state, status: S[outcome.kind], outcome });
    }
    case 'RECOVER':
      if (state.status !== S.OUTCOME_UNCERTAIN) return invalid(state, event, 'NOT_UNCERTAIN');
      if (!state.attempt) return invalid(state, event, 'NO_ATTEMPT');
      return done({ status: S.RECOVERING, draft: null, attempt: state.attempt, outcome: { kind: 'RECOVERING', previous: state.outcome }, recoveries: state.recoveries + 1 });
    case 'RECOVERED': {
      if (state.status !== S.RECOVERING) return invalid(state, event, 'NOT_RECOVERING');
      const { result } = event;
      if (result?.kind === 'CREATED' && isCreatedRun(result.run, state.attempt)) {
        return done({ ...state, status: S.CREATED, outcome: { kind: 'CREATED', run: result.run, replayed: false, recovered: true, source: result.source, lookup: result.lookup, account: result.account ?? null } });
      }
      if (result?.kind === 'REJECTED') return done({ ...state, status: S.REJECTED, outcome: { ...result, recovered: true } });
      if (result?.kind === 'OUTCOME_UNCERTAIN') return done({ ...state, status: S.OUTCOME_UNCERTAIN, outcome: { ...result, recoveryAttempts: state.recoveries } });
      return invalid(state, event, 'RESULT_NOT_VALID');
    }
    case 'RECOVERY_FAILED': {
      if (state.status !== S.RECOVERING) return invalid(state, event, 'NOT_RECOVERING');
      const base = decideRunRecovery({ failure: classifyRunRecoveryFailure(event.error), lookup: event.lookup ?? null, request: state.attempt?.request ?? null });
      return done({ ...state, status: S.OUTCOME_UNCERTAIN, outcome: { ...base, recoveryAttempts: state.recoveries } });
    }
    case 'DISMISS':
      if (![S.CREATED, S.REJECTED, S.AUTH_REQUIRED].includes(state.status)) return invalid(state, event, 'DISMISS_NOT_ALLOWED_HERE');
      return done(INITIAL_NEW_RUN);
    default:
      return invalid(state, event, 'UNKNOWN_EVENT');
  }
}
