import { AppError, ERROR_CODES } from '../../services/appError.js';
import { isIdempotencyKey } from '../../utils/idempotencyKey.js';
import { fingerprintOf, isPlaceOrderRequest } from '../../utils/placeOrderContract.js';

/**
 * The pure model of ONE order submission (Batch 14b): the attempt, the states it goes through, and how an answer or a failure is classified. No React, no store, no clock, no network, no storage, no random.
 * Source of the contract: backend/docs/openapi.yaml (read only), POST /orders and the Idempotency-Key parameter; docs/batches/batch-14-order-submission.md (the 14a audit) holds the evidence per rule.
 *
 * Three things are kept apart on purpose:
 * - the ATTEMPT is one possibly server-side operation: its Idempotency-Key, the exact request and the context (authentication generation, account, run) it was made in. It never changes once made;
 * - the STATE is where that attempt is: IDLE, SUBMITTING, ACCEPTED, REJECTED, AUTH_REQUIRED or OUTCOME_UNCERTAIN;
 * - the CONTEXT is what the screen shows now. A late answer belongs to the attempt's context, not to the context of the screen (submissionController.js).
 *
 * What the states mean (and do not):
 * - ACCEPTED: the server answered 201 for this order. The order is RECEIVED (PENDING_ACK or QUEUED). It is not executed and not settled: fills and T+2 settlement come later (SUB-08).
 * - REJECTED: the contract establishes that no order was made (400, 404, a stored 409 business refusal, a listed 503, or a request that never left).
 * - AUTH_REQUIRED: 401. The server checks the token before it does anything, so no order was made.
 * - OUTCOME_UNCERTAIN: the request may have reached the server (timeout, lost connection, unreadable answer, OUTCOME_UNCONFIRMED, REQUEST_IN_PROGRESS, or any answer this file does not know). It is NOT "failed", it is
 *   never retried by itself, and it holds its key until a later batch resolves it (recovery is Batch 14c).
 * Batch 14c adds RECOVERING (an explicit, user-asked check of an uncertain attempt with GET /requests/{key}) and what its answers mean:
 * - a receipt COMPLETED with a 201 for THIS request is evidence that the order was accepted (ACCEPTED); a stored business refusal (409/422) is evidence that no order was made (REJECTED);
 * - a missing receipt (404), a timeout, an unreadable answer, a receipt that does not match, an order that is missing, or anything unknown leaves the attempt OUTCOME_UNCERTAIN: a missing receipt is NOT proof that the order does not exist (SUB-03);
 * - an authentication failure while recovering does NOT make the attempt AUTH_REQUIRED (that status means "nothing was created", which is not known here): it stays OUTCOME_UNCERTAIN with the reason RECOVERY_AUTH_REQUIRED, so
 *   its key can not be thrown away or replaced;
 * - nothing here ever sends a POST again, makes a key, or looks for an order by price, quantity or time.
 * INTENT: a key belongs to an INTENT, never to a payload. Two orders with the same instrument, side, quantity and price are two intents and have two keys. BEGIN is always a NEW intent (it needs a key that is not the attempt's);
 * RETRY is the SAME intent (it reuses the attempt it already has, unchanged) and only exists where sending the same key again can make sense (a request that never left, a 503 that made nothing, a 401).
 * RESEND: when a check answered "no finished request with this key" (RECEIPT_NOT_FOUND) the customer may send the SAME attempt again. The server keeps one result per key and never removes it, so this can make at most one
 * order. A resend that gets no clear answer (401, a 503, a request that never left) stays OUTCOME_UNCERTAIN: those answers speak of the resend only, and the first send may have made the order.
 * ABANDON: after at least one check the customer may let go of an uncertain attempt (they looked in the order list). It is their statement, not a finding of this code.
 * Cancelling is not here.
 */
export const SUBMISSION_STATUS = Object.freeze({
  IDLE: 'IDLE',
  SUBMITTING: 'SUBMITTING',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  OUTCOME_UNCERTAIN: 'OUTCOME_UNCERTAIN',
  RECOVERING: 'RECOVERING', // Batch 14c
});

export const INITIAL_SUBMISSION = Object.freeze({ status: SUBMISSION_STATUS.IDLE, attempt: null, outcome: null, recoveries: 0 });

/** The rejected categories after which the SAME intent may be sent again with the SAME key: the request never left, or the server said it was not available and made nothing. Stored refusals (FUNDS, CONTEXT, KEY_CONFLICT, TRADING) and a 400 give the same answer again, so they are not offered. */
export const RETRYABLE_REJECTIONS = Object.freeze(['NOT_SENT', 'UNAVAILABLE_NOW']);

/**
 * One attempt. Throws when the key is not a UUID, the request is not a PlaceOrderRequest, or the request is not for the account and run of the context (an attempt can not be bound to a place it is not for).
 * @param {object} input
 * @param {string} input.key the Idempotency-Key (made by the caller with utils/idempotencyKey.js)
 * @param {object} input.request a PlaceOrderRequest
 * @param {{ key: string, authGeneration: number, accountId: number | null, runId: number | null }} input.context
 * @param {string} [input.label] the symbol of the order, for the screen only
 */
export function createAttempt({ key, request, context, label = '' }) {
  if (!isIdempotencyKey(key)) throw new TypeError('An attempt needs an Idempotency-Key that is a UUID.');
  if (!isPlaceOrderRequest(request)) throw new TypeError('An attempt needs a PlaceOrderRequest.');
  if (!context || typeof context.key !== 'string' || !Number.isInteger(context.authGeneration)) throw new TypeError('An attempt needs its context.');
  if (context.accountId !== request.accountId || context.runId !== request.paperRunId) throw new TypeError('The request is not for the account and run of the context.');
  return Object.freeze({
    key,
    request,
    fingerprint: fingerprintOf(request),
    contextKey: context.key,
    authGeneration: context.authGeneration,
    accountId: context.accountId,
    runId: context.runId,
    label,
  });
}

/** The state of an attempt that was sent before the page was loaded again and whose outcome is not known here (SUB-04). Only a check of its key can settle it. */
export function restoredSubmission(attempt) {
  return Object.freeze({ status: SUBMISSION_STATUS.OUTCOME_UNCERTAIN, attempt, outcome: uncertain('PAGE_RELOADED', null, null), recoveries: 0 });
}

/** Whether the same attempt may be sent again from this state (see RETRY in `transition`). */
export function canRetry(state) {
  return state.status === SUBMISSION_STATUS.AUTH_REQUIRED
    || (state.status === SUBMISSION_STATUS.REJECTED && RETRYABLE_REJECTIONS.includes(state.outcome?.category))
    || canResend(state);
}

/** An uncertain attempt that the server says it has no result for: the same key may be sent again. */
export const canResend = (state) => state.status === SUBMISSION_STATUS.OUTCOME_UNCERTAIN && state.outcome?.reason === 'RECEIPT_NOT_FOUND';

/** An uncertain attempt the customer may let go of: it was checked at least once. */
export const canAbandon = (state) => state.status === SUBMISSION_STATUS.OUTCOME_UNCERTAIN && state.recoveries > 0;

// The codes the OpenAPI names for POST /orders (its 404, 409 and 503 responses and the Idempotency-Key text).
const NOT_FOUND = new Set(['ACCOUNT_NOT_FOUND', 'PAPER_RUN_NOT_FOUND', 'INSTRUMENT_NOT_FOUND']);
const CONFLICT = new Map([
  ['INSUFFICIENT_BUYING_POWER', 'FUNDS'],
  ['INSUFFICIENT_SHARES', 'FUNDS'],
  ['PAPER_RUN_CLOSED', 'CONTEXT'],
  ['IDEMPOTENCY_KEY_REUSED', 'KEY_CONFLICT'],
  ['ACCOUNT_NOT_ACTIVE', 'CONTEXT'],
  ['INSTRUMENT_SUSPENDED', 'TRADING'],
]);
const UNAVAILABLE_NOW = new Set(['SERVICE_PAUSED', 'TRADING_RULES_MISSING', 'FEE_SCHEDULE_MISSING', 'CALENDAR_NOT_AVAILABLE', 'SETTLEMENT_CALENDAR_MISSING', 'MARKET_DATA_UNAVAILABLE', 'DATABASE_BUSY', 'SERVICE_UNAVAILABLE']);
const UNCERTAIN_REASON = new Map([
  [ERROR_CODES.REQUEST_TIMEOUT, 'TIMEOUT'],
  [ERROR_CODES.NETWORK_ERROR, 'NETWORK'],
  [ERROR_CODES.REQUEST_ABORTED, 'ABORTED'],
  [ERROR_CODES.INVALID_RESPONSE, 'UNREADABLE_RESPONSE'],
  ['OUTCOME_UNCONFIRMED', 'OUTCOME_UNCONFIRMED'],
  ['REQUEST_IN_PROGRESS', 'IN_PROGRESS'],
  ['ORDER_STATUS_UNCERTAIN', 'IN_PROGRESS'],
]);

const rejected = (category, code, error) => ({ kind: 'REJECTED', category, code, status: error.status ?? null, requestId: error.requestId ?? null, retryAfterSeconds: error.retryAfterSeconds ?? null });
const uncertain = (reason, code, error) => ({ kind: 'OUTCOME_UNCERTAIN', reason, code, status: error?.status ?? null, requestId: error?.requestId ?? null, retryAfterSeconds: error?.retryAfterSeconds ?? null });

/**
 * What a failed POST /orders means, as data only: the screen's words are the presentation's. The raw server message is NOT part of the result. Anything not listed is OUTCOME_UNCERTAIN ('UNRECOGNIZED'):
 * an unfamiliar answer is never turned into a definite failure.
 * @param {unknown} error what the service threw
 * @returns {{ kind: 'REJECTED' | 'AUTH_REQUIRED' | 'OUTCOME_UNCERTAIN', category?: string, reason?: string, code: string | null, status: number | null, requestId: string | null, retryAfterSeconds: number | null }}
 */
export function classifySubmissionFailure(error) {
  if (!(error instanceof AppError)) return uncertain('UNRECOGNIZED', null, null);
  const { status, code } = error;
  if (error.outcomeUncertain === true) return uncertain(UNCERTAIN_REASON.get(code) ?? 'UNRECOGNIZED', code, error);
  // The request never left (a bad request caught before it was sent, or a context that changed before it was sent): nothing was made.
  if (status === null && (code === ERROR_CODES.INVALID_REQUEST || code === ERROR_CODES.REQUEST_ABORTED)) return rejected('NOT_SENT', code, error);
  if (status === 401) return { kind: 'AUTH_REQUIRED', code, status, requestId: error.requestId ?? null, retryAfterSeconds: null };
  if (status === 400) return rejected('INPUT', code, error);
  if (status === 404 && NOT_FOUND.has(code)) return rejected('CONTEXT', code, error);
  if (status === 409 && CONFLICT.has(code)) return rejected(CONFLICT.get(code), code, error);
  if (status === 429 || (status === 503 && UNAVAILABLE_NOW.has(code))) return rejected('UNAVAILABLE_NOW', code, error); // 429: refused before the route, so nothing was made
  return uncertain('UNRECOGNIZED', code ?? null, error);
}

const invalid = (state, event, reason) => ({ ok: false, reason, from: state.status, event: event?.type ?? null });
const done = (state) => ({ ok: true, state: Object.freeze(state) });
const validAttempt = (attempt) => Boolean(attempt) && isIdempotencyKey(attempt.key) && isPlaceOrderRequest(attempt.request) && attempt.fingerprint === fingerprintOf(attempt.request);

/** A resend whose answer says only that the RESEND did nothing: the first send is still open, so the attempt stays uncertain. */
function afterResend(outcome) {
  if (outcome.kind === 'AUTH_REQUIRED') return { ...outcome, kind: 'OUTCOME_UNCERTAIN', reason: 'RECOVERY_AUTH_REQUIRED' };
  if (outcome.kind === 'REJECTED' && RETRYABLE_REJECTIONS.includes(outcome.category)) {
    const { category, ...rest } = outcome;
    return { ...rest, kind: 'OUTCOME_UNCERTAIN', reason: category === 'NOT_SENT' ? 'RESEND_NOT_SENT' : 'SERVER_UNAVAILABLE' };
  }
  return outcome;
}

/**
 * What a failed GET /requests/{key} means: ALWAYS OUTCOME_UNCERTAIN (a failed check proves nothing about the order), with the reason as data. Not an AppError, or anything not listed: 'UNRECOGNIZED'.
 * @returns {{ kind: 'OUTCOME_UNCERTAIN', reason: string, code: string | null, status: number | null, requestId: string | null, retryAfterSeconds: number | null }}
 */
export function classifyRecoveryFailure(error) {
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

/** How the lookup of the order a receipt points to failed: 'MISSING' (404), 'MISMATCH' (an answer that is not the order that was asked for, or not readable), or 'FAILED' (anything else: it says nothing about the order). */
export function classifyLookupFailure(error) {
  if (error instanceof AppError && error.status === 404) return 'MISSING';
  if (error instanceof AppError && error.code === ERROR_CODES.INVALID_RESPONSE) return 'MISMATCH';
  return 'FAILED';
}

/**
 * The result of a recovery, from a verified receipt and the lookup of its order. Pure.
 * @param {{ receipt: { outcome: 'COMPLETED', order: object } | { outcome: 'REJECTED', httpStatus: number, code: string }, lookup?: { status: 'CONFIRMED', order: object } | { status: 'MISSING' | 'MISMATCH' | 'FAILED' } | null }} input
 * @returns {object} `{ kind: 'ACCEPTED', order, source, lookup }`, `{ kind: 'REJECTED', ...classification }` or `{ kind: 'OUTCOME_UNCERTAIN', reason, ... }`
 */
export function decideRecovery({ receipt, lookup = null }) {
  if (receipt?.outcome === 'REJECTED') {
    const failure = classifySubmissionFailure(new AppError('stored refusal', { status: receipt.httpStatus, code: receipt.code }));
    return failure.kind === 'REJECTED' ? { ...failure, source: 'RECEIPT' } : uncertain('UNRECOGNIZED', receipt.code ?? null, null);
  }
  if (receipt?.outcome !== 'COMPLETED' || !receipt.order) return uncertain('RECEIPT_UNREADABLE', null, null);
  const status = lookup?.status ?? 'FAILED';
  if (status === 'MISSING') return uncertain('RECEIPT_ORDER_MISSING', null, null);
  if (status === 'MISMATCH') return uncertain('RECEIPT_ORDER_MISMATCH', null, null);
  if (status === 'CONFIRMED' && lookup.order) {
    // The order as it is NOW (its status moves on), with the reservation figures of the stored first answer (the order endpoint does not carry them).
    const { reservedCash, reservedQuantity, estimatedFees, createdAt } = receipt.order;
    return { kind: 'ACCEPTED', order: { ...lookup.order, reservedCash, reservedQuantity, estimatedFees, createdAt }, source: 'ORDER_LOOKUP', lookup: 'CONFIRMED' };
  }
  // The receipt alone is the server's own record that the order was accepted; a lookup that failed to answer does not undo it.
  return { kind: 'ACCEPTED', order: receipt.order, source: 'RECEIPT', lookup: 'UNAVAILABLE' };
}

/**
 * The only way a state changes. Returns `{ ok: true, state }` or `{ ok: false, reason, from, event }` (the old state stays the caller's).
 *
 * Events:
 *   BEGIN { attempt }    a NEW intent: IDLE, REJECTED or AUTH_REQUIRED -> SUBMITTING, with a key that is NOT the one of the attempt before (even for an identical payload). Not from SUBMITTING, RECOVERING, ACCEPTED, or OUTCOME_UNCERTAIN.
 *   RETRY { attempt }    the SAME intent: AUTH_REQUIRED, REJECTED of a retryable category, or OUTCOME_UNCERTAIN with no receipt on the server (a resend) -> SUBMITTING, with exactly the attempt the state holds (same key, same request).
 *   SUCCEEDED { order, replayed }   SUBMITTING -> ACCEPTED
 *   FAILED { error }     SUBMITTING -> REJECTED | AUTH_REQUIRED | OUTCOME_UNCERTAIN (classifySubmissionFailure)
 *   RECOVER              OUTCOME_UNCERTAIN -> RECOVERING (counts the check). Nothing else can start a recovery.
 *   RECOVERED { result } RECOVERING -> ACCEPTED | REJECTED | OUTCOME_UNCERTAIN (decideRecovery)
 *   RECOVERY_FAILED { error }  RECOVERING -> OUTCOME_UNCERTAIN (classifyRecoveryFailure)
 *   ABANDON              OUTCOME_UNCERTAIN, checked at least once -> IDLE. The customer's own decision.
 *   DISMISS              ACCEPTED, REJECTED or AUTH_REQUIRED -> IDLE. Not from OUTCOME_UNCERTAIN or RECOVERING: the attempt may exist on the server and its key must not be thrown away.
 * @param {{ status: string, attempt: object | null, outcome: object | null, recoveries: number }} state
 * @param {{ type: string }} event
 */
export function transition(state, event) {
  const S = SUBMISSION_STATUS;
  switch (event?.type) {
    case 'BEGIN': {
      if (![S.IDLE, S.REJECTED, S.AUTH_REQUIRED].includes(state.status)) return invalid(state, event, 'BEGIN_NOT_ALLOWED_HERE');
      if (!validAttempt(event.attempt)) return invalid(state, event, 'ATTEMPT_NOT_VALID');
      if (state.attempt && state.attempt.key === event.attempt.key) return invalid(state, event, 'NEW_INTENT_NEEDS_NEW_KEY');
      return done({ status: S.SUBMITTING, attempt: event.attempt, outcome: null, recoveries: 0 });
    }
    case 'RETRY': {
      if (!canRetry(state)) return invalid(state, event, 'RETRY_NOT_ALLOWED_HERE');
      const attempt = event.attempt;
      if (!validAttempt(attempt) || !state.attempt || attempt.key !== state.attempt.key || attempt.fingerprint !== state.attempt.fingerprint) return invalid(state, event, 'RETRY_MUST_REUSE_ATTEMPT');
      // `resend` remembers that an earlier send of this attempt is still open (see afterResend).
      return done(canResend(state) ? { status: S.SUBMITTING, attempt: state.attempt, outcome: null, recoveries: state.recoveries, resend: true } : { status: S.SUBMITTING, attempt: state.attempt, outcome: null, recoveries: 0 });
    }
    case 'SUCCEEDED':
      if (state.status !== S.SUBMITTING) return invalid(state, event, 'NOT_SUBMITTING');
      if (!event.order || typeof event.order.orderId !== 'number') return invalid(state, event, 'NO_ORDER');
      return done({ ...state, status: S.ACCEPTED, outcome: { kind: 'ACCEPTED', order: event.order, replayed: event.replayed === true, executed: false } });
    case 'FAILED': {
      if (state.status !== S.SUBMITTING) return invalid(state, event, 'NOT_SUBMITTING');
      const { resend = false, ...rest } = state;
      const outcome = resend ? afterResend(classifySubmissionFailure(event.error)) : classifySubmissionFailure(event.error);
      return done({ ...rest, status: S[outcome.kind], outcome });
    }
    case 'RECOVER':
      if (state.status !== S.OUTCOME_UNCERTAIN) return invalid(state, event, 'NOT_UNCERTAIN');
      if (!state.attempt) return invalid(state, event, 'NO_ATTEMPT');
      return done({ status: S.RECOVERING, attempt: state.attempt, outcome: { kind: 'RECOVERING', previous: state.outcome }, recoveries: state.recoveries + 1 });
    case 'RECOVERED': {
      if (state.status !== S.RECOVERING) return invalid(state, event, 'NOT_RECOVERING');
      const result = event.result;
      if (result?.kind === 'ACCEPTED' && result.order && typeof result.order.orderId === 'number') {
        return done({ ...state, status: S.ACCEPTED, outcome: { kind: 'ACCEPTED', order: result.order, replayed: false, executed: false, recovered: true, source: result.source, lookup: result.lookup } });
      }
      if (result?.kind === 'REJECTED') return done({ ...state, status: S.REJECTED, outcome: { ...result, recovered: true } });
      if (result?.kind === 'OUTCOME_UNCERTAIN') return done({ ...state, status: S.OUTCOME_UNCERTAIN, outcome: { ...result, recoveryAttempts: state.recoveries } });
      return invalid(state, event, 'RESULT_NOT_VALID');
    }
    case 'RECOVERY_FAILED': {
      if (state.status !== S.RECOVERING) return invalid(state, event, 'NOT_RECOVERING');
      return done({ ...state, status: S.OUTCOME_UNCERTAIN, outcome: { ...classifyRecoveryFailure(event.error), recoveryAttempts: state.recoveries } });
    }
    case 'ABANDON':
      return canAbandon(state) ? done(INITIAL_SUBMISSION) : invalid(state, event, 'ABANDON_NOT_ALLOWED_HERE');
    case 'DISMISS':
      if (![S.ACCEPTED, S.REJECTED, S.AUTH_REQUIRED].includes(state.status)) return invalid(state, event, 'DISMISS_NOT_ALLOWED_HERE');
      return done(INITIAL_SUBMISSION);
    default:
      return invalid(state, event, 'UNKNOWN_EVENT');
  }
}
