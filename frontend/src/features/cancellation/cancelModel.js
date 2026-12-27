import { AppError, ERROR_CODES } from '../../services/appError.js';
import { cancelFingerprintOf, isCancelRequest } from '../../utils/cancelOrderContract.js';
import { isIdempotencyKey } from '../../utils/idempotencyKey.js';
import { describeOrderStatus, ORDER_STATUSES } from '../orders/orderStatus.js';
import { remainingQuantity } from '../orders/orderFormat.js';

/**
 * The pure model of ONE order cancellation (Batch 15b): who may be offered a cancel, the attempt, the states it goes through, and how an answer or a failure is classified. No React, no store, no clock, no network, no storage, no random.
 * Contract: backend/docs/openapi.yaml (read only), POST /orders/{orderId}/cancel, GET /requests/{key}?operation=CANCEL_ORDER, GET /orders/{orderId}; docs/batches/batch-15-cancellation-reset.md holds the evidence per rule (the Batch 15a audit).
 *
 * WHAT THE CONTRACT DOES AND DOES NOT SAY (so what this model must not claim):
 * - A 200 carries the Order with status CANCELED. The contract has no separate "cancel requested / accepted / confirmed" states, so there are exactly two certain outcomes: CANCELED (a 200 for this order) and REJECTED (a refusal the contract establishes).
 *   Everything else is OUTCOME_UNCERTAIN. No "pembatalan diminta" state is made up (CAN-04).
 * - The statuses that may be cancelled (QUEUED, PENDING_ACK, WORKING, PARTIALLY_FILLED) and the finished ones come from the BACKEND CODE, not from the OpenAPI, which says only "a finished order" (CAN-01, ORD-19). So eligibility here is ADVISORY: it only decides
 *   whether the app OFFERS a cancel. The server is the authority and may refuse.
 * - Cancelling releases the OPEN remainder. It does not reverse fills. How much money is released is not in the contract (CAN-05): nothing here knows or says it.
 *
 * Three things are kept apart (as in the submission model):
 * - the ATTEMPT is one possibly server-side operation: its Idempotency-Key, the exact cancel request (order, account, run, the version and fills the user SAW) and the context it was made in. It never changes once made;
 * - the STATE is where that attempt is: IDLE, CONFIRMING, CANCELLING, CANCELED, REJECTED, AUTH_REQUIRED, OUTCOME_UNCERTAIN or RECOVERING;
 * - the CONTEXT is what the screen shows now (cancelController.js).
 *
 * INTENT: a key belongs to an INTENT, never to a payload (SUB-15). CONFIRM is always a NEW intent and needs a key that is not the key of the attempt before; RETRY is the SAME intent (the attempt it already has, unchanged) and exists only where sending the same
 * key again can make sense. A conflicting version (VERSION_CONFLICT, CAN-03) is NOT retryable: the same key can only bring back the same stored answer, and a changed `expectedVersion` can never reuse a key. The way forward is to read the order again, look
 * at it, and confirm again as a NEW intent with the version just read.
 * Recovery (RECOVER) is an explicit, user-asked READ; nothing here sends a POST again, makes a key, or decides success from the current status of the order alone.
 */
export const CANCEL_STATUS = Object.freeze({
  IDLE: 'IDLE',
  CONFIRMING: 'CONFIRMING',
  CANCELLING: 'CANCELLING',
  CANCELED: 'CANCELED', // the contract's own spelling (one L)
  REJECTED: 'REJECTED',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  OUTCOME_UNCERTAIN: 'OUTCOME_UNCERTAIN',
  RECOVERING: 'RECOVERING',
});

export const INITIAL_CANCELLATION = Object.freeze({ status: CANCEL_STATUS.IDLE, draft: null, attempt: null, outcome: null, recoveries: 0 });

/** The rejected categories after which the SAME intent may be sent again with the SAME key: the request never left, or the server said it was not available and made nothing. Stored refusals and a stale version give the same answer again, so they are not offered. */
export const RETRYABLE_CANCEL_REJECTIONS = Object.freeze(['NOT_SENT', 'UNAVAILABLE_NOW']);

// ---------------------------------------------------------------------------------------------------------------- eligibility

/** The statuses in which part of an order may still be open (so "cancel the rest" may apply). Implementation-derived (CAN-01). It is the same definition orderStatus.js uses for `open`; it is read from there, not copied. */
const isOpenStatus = (status) => describeOrderStatus(status).open;

export const ELIGIBILITY = Object.freeze({ ELIGIBLE: 'ELIGIBLE', INELIGIBLE: 'INELIGIBLE', UNKNOWN: 'UNKNOWN', UNVERIFIED: 'UNVERIFIED' });

/**
 * Whether the app may OFFER a cancel for this order. Advisory only: the server decides.
 *  - ELIGIBLE     the order is of this account and run, its status is one that is open, something is left, and the version the user would confirm is known. Carries `expectedVersion` and `remaining` (shares).
 *  - INELIGIBLE   a known reason not to offer: the order is of another account or run, it is finished, or nothing is left.
 *  - UNKNOWN      the app can not tell: there is no order, the status is not one of the contract's, or it is UNKNOWN (the server itself does not know yet; it would answer 409 ORDER_STATUS_UNCERTAIN).
 *  - UNVERIFIED   it could be open, but something needed to confirm safely is missing: the version (never made up: the cancel is then not offered), the filled quantity (so the rest is not known), or the data is marked stale.
 * `stale` is for the caller that knows its reading is not current (for example a refresh that failed): stale data never implies permission.
 *
 * @param {object} input
 * @param {object | null} input.order a normalized order (orderContract.normalizeOrder)
 * @param {{ accountId: number | null, runId: number | null }} input.context the account and run on screen
 * @param {boolean} [input.stale]
 * @returns {{ verdict: string, reason: string, advisory: true, status: string | null, expectedVersion?: number, remaining?: number }}
 */
export function assessCancellation({ order, context, stale = false } = {}) {
  const result = (verdict, reason, extra = {}) => ({ verdict, reason, advisory: true, status: typeof order?.status === 'string' ? order.status : null, ...extra });
  if (order === null || typeof order !== 'object' || !Number.isSafeInteger(order.orderId)) return result(ELIGIBILITY.UNKNOWN, 'NO_ORDER');
  if (!context || !Number.isSafeInteger(context.accountId) || !Number.isSafeInteger(context.runId)) return result(ELIGIBILITY.UNKNOWN, 'NO_CONTEXT');
  if (order.accountId !== context.accountId || order.paperRunId !== context.runId) return result(ELIGIBILITY.INELIGIBLE, 'OTHER_ACCOUNT_OR_RUN');
  if (typeof order.status !== 'string' || !ORDER_STATUSES.includes(order.status)) return result(ELIGIBILITY.UNKNOWN, 'UNRECOGNIZED_STATUS');
  if (order.status === 'UNKNOWN') return result(ELIGIBILITY.UNKNOWN, 'OUTCOME_NOT_KNOWN');
  if (!isOpenStatus(order.status)) return result(ELIGIBILITY.INELIGIBLE, 'ALREADY_FINAL');
  const remaining = remainingQuantity(order.filledQuantity, order.quantity);
  if (remaining === null) return result(ELIGIBILITY.UNVERIFIED, 'REMAINING_UNKNOWN');
  if (remaining <= 0) return result(ELIGIBILITY.INELIGIBLE, 'NOTHING_LEFT');
  if (!Number.isSafeInteger(order.version) || order.version < 0) return result(ELIGIBILITY.UNVERIFIED, 'VERSION_MISSING');
  if (stale === true) return result(ELIGIBILITY.UNVERIFIED, 'STALE');
  return result(ELIGIBILITY.ELIGIBLE, 'OPEN_WITH_REMAINDER', { expectedVersion: order.version, remaining });
}

// ---------------------------------------------------------------------------------------------------------------- attempt

/**
 * One attempt. Throws when the key is not a UUID, the request is not a cancel request, or the request is not for the account, run and order of the context (an attempt can not be bound to a place it is not for).
 * @param {object} input
 * @param {string} input.key the Idempotency-Key (made by the caller with utils/idempotencyKey.js, once per intent)
 * @param {object} input.request a cancel request
 * @param {{ key: string, authGeneration: number, accountId: number | null, runId: number | null, orderId: number | null }} input.context
 */
export function createCancelAttempt({ key, request, context }) {
  if (!isIdempotencyKey(key)) throw new TypeError('An attempt needs an Idempotency-Key that is a UUID.');
  if (!isCancelRequest(request)) throw new TypeError('An attempt needs a cancel request.');
  if (!context || typeof context.key !== 'string' || !Number.isInteger(context.authGeneration)) throw new TypeError('An attempt needs its context.');
  if (context.accountId !== request.accountId || context.runId !== request.paperRunId || context.orderId !== request.orderId) throw new TypeError('The request is not for the account, run and order of the context.');
  return Object.freeze({
    key,
    request,
    fingerprint: cancelFingerprintOf(request),
    contextKey: context.key,
    authGeneration: context.authGeneration,
    accountId: context.accountId,
    runId: context.runId,
    orderId: context.orderId,
  });
}

// ---------------------------------------------------------------------------------------------------------------- classification

// The codes the OpenAPI names for the cancel (409 Conflict: ORDER_NOT_CANCELABLE, VERSION_CONFLICT; 404 ORDER_NOT_FOUND; the Idempotency-Key text: IDEMPOTENCY_KEY_REUSED, REQUEST_IN_PROGRESS, ORDER_STATUS_UNCERTAIN, OUTCOME_UNCONFIRMED) and the
// service-unavailable codes of its ServiceUnavailable response. A code only the backend source shows is marked.
const CONFLICT = new Map([
  ['ORDER_NOT_CANCELABLE', 'ALREADY_FINAL'],
  ['VERSION_CONFLICT', 'STALE_VERSION'],
  ['IDEMPOTENCY_KEY_REUSED', 'KEY_CONFLICT'],
]);
const UNAVAILABLE_NOW = new Set(['DATABASE_BUSY', 'SERVICE_UNAVAILABLE', 'SERVICE_PAUSED', 'CALENDAR_NOT_AVAILABLE', 'SETTLEMENT_CALENDAR_MISSING', 'MARKET_DATA_UNAVAILABLE']);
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
 * What a failed POST /orders/{id}/cancel means, as data only: the screen's words are the presentation's. The raw server message is NOT part of the result. Anything not listed is OUTCOME_UNCERTAIN ('UNRECOGNIZED'): an unfamiliar answer is never turned into a
 * definite failure, and nothing is called "cancelled" or "still open" from a failure.
 *
 * ORDER_STATUS_UNCERTAIN (409) is the one code looked at BEFORE the shared "may have changed data" flag of the transport: the server refuses the cancel because it is still confirming the ORDER, and does not store that refusal (OpenAPI, Idempotency-Key text:
 * "temporary conflicts such as 409 ORDER_STATUS_UNCERTAIN" can be sent again with the same key). It is a refusal that made nothing, so it is REJECTED `UNAVAILABLE_NOW` (the same key may be sent again, by the user, later). That a refusal made nothing
 * is the server's design (a conflict thrown inside the transaction rolls it back, backend code), not a sentence of the OpenAPI.
 * @param {unknown} error what the service threw
 */
export function classifyCancelFailure(error) {
  if (!(error instanceof AppError)) return uncertain('UNRECOGNIZED', null, null);
  const { status, code } = error;
  if (status === 409 && code === 'ORDER_STATUS_UNCERTAIN') return rejected('UNAVAILABLE_NOW', code, error);
  if (error.outcomeUncertain === true) return uncertain(UNCERTAIN_REASON.get(code) ?? 'UNRECOGNIZED', code, error);
  // The request never left (a bad request caught before it was sent, or a context that changed before it was sent): nothing was made.
  if (status === null && (code === ERROR_CODES.INVALID_REQUEST || code === ERROR_CODES.REQUEST_ABORTED)) return rejected('NOT_SENT', code, error);
  if (status === 401) return { kind: 'AUTH_REQUIRED', code, status, requestId: error.requestId ?? null, retryAfterSeconds: null };
  if (status === 400) return rejected('INPUT', code, error);
  if (status === 404 && code === 'ORDER_NOT_FOUND') return rejected('NOT_FOUND', code, error);
  if (status === 409 && CONFLICT.has(code)) return rejected(CONFLICT.get(code), code, error);
  if (status === 429 || (status === 503 && UNAVAILABLE_NOW.has(code))) return rejected('UNAVAILABLE_NOW', code, error); // 429: refused before the route, so nothing was made
  return uncertain('UNRECOGNIZED', code ?? null, error);
}

/**
 * What a failed GET /requests/{key} means: ALWAYS OUTCOME_UNCERTAIN (a failed check proves nothing about the order), with the reason as data. Not an AppError, or anything not listed: 'UNRECOGNIZED'.
 * A 404 is 'RECEIPT_NOT_FOUND': not a failure of the cancel (a refusal the server does not store has no receipt, and a cancel still running has none yet).
 */
export function classifyCancelRecoveryFailure(error) {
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

/** How the read of the order failed: 'MISSING' (404), 'MISMATCH' (an answer that is not the order asked for, or not readable), or 'FAILED' (anything else: it says nothing about the order). */
export function classifyCancelLookupFailure(error) {
  if (error instanceof AppError && error.status === 404) return 'MISSING';
  if (error instanceof AppError && error.code === ERROR_CODES.INVALID_RESPONSE) return 'MISMATCH';
  return 'FAILED';
}

/**
 * The result of a recovery, from a verified receipt and the read of the order. Pure.
 *
 * Only the RECEIPT can say that THIS request cancelled the order. A receipt COMPLETED is the server's own record that the cancel with this key was done; then the order as it is now is read to show it, and it must agree (a finished CANCELED order).
 * What the order says WITHOUT such a receipt is only an observation (`observation`): an order that is CANCELED now may have been cancelled by another request, and an order that is still open does not prove the request failed. Both stay OUTCOME_UNCERTAIN.
 *
 * @param {object} input
 * @param {{ outcome: 'COMPLETED', order: object } | { outcome: 'REJECTED', httpStatus: number, code: string } | null} [input.receipt] a verified receipt, or null when there is none
 * @param {{ status: 'CONFIRMED', order: object } | { status: 'MISSING' | 'MISMATCH' | 'FAILED' } | null} [input.lookup] the read of the order
 * @param {object | null} [input.failure] when there is no receipt: the classified failure of reading it (classifyCancelRecoveryFailure)
 * @returns {object} `{ kind: 'CANCELED', order, source, lookup }`, `{ kind: 'REJECTED', ... }` or `{ kind: 'OUTCOME_UNCERTAIN', reason, observation?, ... }`
 */
export function decideCancelRecovery({ receipt = null, lookup = null, failure = null } = {}) {
  if (receipt === null) {
    const base = failure ?? uncertain('RECEIPT_UNREADABLE', null, null);
    return lookup?.status === 'CONFIRMED' ? { ...base, observation: observationOf(lookup.order) } : base;
  }
  if (receipt.outcome === 'REJECTED') {
    const refusal = classifyCancelFailure(new AppError('stored refusal', { status: receipt.httpStatus, code: receipt.code }));
    return refusal.kind === 'REJECTED' ? { ...refusal, source: 'RECEIPT' } : uncertain('UNRECOGNIZED', receipt.code ?? null, null);
  }
  if (receipt.outcome !== 'COMPLETED' || !receipt.order || receipt.order.status !== 'CANCELED') return uncertain('RECEIPT_UNREADABLE', null, null);
  const status = lookup?.status ?? 'FAILED';
  if (status === 'MISSING') return uncertain('RECEIPT_ORDER_MISSING', null, null);
  if (status === 'MISMATCH') return uncertain('RECEIPT_ORDER_MISMATCH', null, null);
  if (status === 'CONFIRMED' && lookup.order) {
    // A cancelled order is finished and does not change: if it is not CANCELED now, or has FEWER fills than the receipt, the two answers contradict each other and nothing is decided from either.
    const now = lookup.order;
    const contradicts = now.status !== 'CANCELED' || (Number.isSafeInteger(now.filledQuantity) && Number.isSafeInteger(receipt.order.filledQuantity) && now.filledQuantity < receipt.order.filledQuantity);
    if (contradicts) return { ...uncertain('RECEIPT_ORDER_CONTRADICTS', null, null), observation: observationOf(now) };
    return { kind: 'CANCELED', order: now, source: 'RECEIPT_AND_ORDER', lookup: 'CONFIRMED' };
  }
  // The receipt alone is the server's own record that the cancel was done; a read that failed to answer does not undo it.
  return { kind: 'CANCELED', order: receipt.order, source: 'RECEIPT', lookup: 'UNAVAILABLE' };
}

/** What the order itself said when it was read WITHOUT a receipt: a fact to show, never a verdict about the request. */
export const observationOf = (order) => Object.freeze({ orderId: order.orderId, status: order.status, version: order.version, filledQuantity: order.filledQuantity, quantity: order.quantity });

// ---------------------------------------------------------------------------------------------------------------- state machine

const invalid = (state, event, reason) => ({ ok: false, reason, from: state.status, event: event?.type ?? null });
const done = (state) => ({ ok: true, state: Object.freeze(state) });
const validAttempt = (attempt) => Boolean(attempt) && isIdempotencyKey(attempt.key) && isCancelRequest(attempt.request) && attempt.fingerprint === cancelFingerprintOf(attempt.request);
const validDraft = (draft) => Boolean(draft) && isCancelRequest(draft.request) && draft.request.expectedVersion !== null && draft.order && draft.order.orderId === draft.request.orderId;

/**
 * The only way a state changes. Returns `{ ok: true, state }` or `{ ok: false, reason, from, event }` (the old state stays the caller's).
 *
 * Events:
 *   OPEN { draft }        the user asks to cancel an order: IDLE, REJECTED or AUTH_REQUIRED -> CONFIRMING. The draft holds the order as the user SEES it and the cancel request built from it (the version frozen). No key exists yet.
 *   CLOSE                 CONFIRMING -> IDLE (the user went back). Nothing was sent, so nothing is lost.
 *   CONFIRM { attempt }   CONFIRMING -> CANCELLING, a NEW intent: the attempt must be for the draft's request and its key must NOT be the key of the attempt before (even for an identical request).
 *   RETRY { attempt }     the SAME intent: AUTH_REQUIRED, or REJECTED of a retryable category -> CANCELLING, with exactly the attempt the state holds. Never after STALE_VERSION, ALREADY_FINAL or KEY_CONFLICT.
 *   SUCCEEDED { order, replayed }   CANCELLING -> CANCELED (only an order of this attempt, status CANCELED)
 *   FAILED { error }      CANCELLING -> REJECTED | AUTH_REQUIRED | OUTCOME_UNCERTAIN (classifyCancelFailure)
 *   RECOVER               OUTCOME_UNCERTAIN -> RECOVERING (counts the check). Nothing else can start a recovery.
 *   RECOVERED { result }  RECOVERING -> CANCELED | REJECTED | OUTCOME_UNCERTAIN (decideCancelRecovery)
 *   RECOVERY_FAILED { error, lookup }  RECOVERING -> OUTCOME_UNCERTAIN (classifyCancelRecoveryFailure; `lookup` may add an observation)
 *   DISMISS               CANCELED, REJECTED or AUTH_REQUIRED -> IDLE. Not from CANCELLING, OUTCOME_UNCERTAIN or RECOVERING: the cancellation may have happened on the server and its key must not be thrown away.
 * @param {{ status: string, draft: object | null, attempt: object | null, outcome: object | null, recoveries: number }} state
 * @param {{ type: string }} event
 */
export function transitionCancellation(state, event) {
  const S = CANCEL_STATUS;
  switch (event?.type) {
    case 'OPEN': {
      if (![S.IDLE, S.REJECTED, S.AUTH_REQUIRED].includes(state.status)) return invalid(state, event, 'OPEN_NOT_ALLOWED_HERE');
      if (!validDraft(event.draft)) return invalid(state, event, 'DRAFT_NOT_VALID');
      // The attempt before (if any) is kept so that the next CONFIRM can be held to a NEW key; it is never sent again from here.
      return done({ status: S.CONFIRMING, draft: event.draft, attempt: state.attempt, outcome: null, recoveries: 0 });
    }
    case 'CLOSE':
      if (state.status !== S.CONFIRMING) return invalid(state, event, 'NOT_CONFIRMING');
      return done(INITIAL_CANCELLATION);
    case 'CONFIRM': {
      if (state.status !== S.CONFIRMING) return invalid(state, event, 'NOT_CONFIRMING');
      const { attempt } = event;
      if (!validAttempt(attempt)) return invalid(state, event, 'ATTEMPT_NOT_VALID');
      if (cancelFingerprintOf(state.draft.request) !== attempt.fingerprint || state.draft.request.accountId !== attempt.request.accountId || state.draft.request.paperRunId !== attempt.request.paperRunId) return invalid(state, event, 'ATTEMPT_NOT_FOR_DRAFT');
      if (state.attempt && state.attempt.key === attempt.key) return invalid(state, event, 'NEW_INTENT_NEEDS_NEW_KEY');
      return done({ status: S.CANCELLING, draft: null, attempt, outcome: null, recoveries: 0 });
    }
    case 'RETRY': {
      const retryable = state.status === S.AUTH_REQUIRED || (state.status === S.REJECTED && RETRYABLE_CANCEL_REJECTIONS.includes(state.outcome?.category));
      if (!retryable) return invalid(state, event, 'RETRY_NOT_ALLOWED_HERE');
      const { attempt } = event;
      if (!validAttempt(attempt) || !state.attempt || attempt.key !== state.attempt.key || attempt.fingerprint !== state.attempt.fingerprint) return invalid(state, event, 'RETRY_MUST_REUSE_ATTEMPT');
      return done({ status: S.CANCELLING, draft: null, attempt: state.attempt, outcome: null, recoveries: 0 });
    }
    case 'SUCCEEDED': {
      if (state.status !== S.CANCELLING) return invalid(state, event, 'NOT_CANCELLING');
      const { order } = event;
      if (!order || order.status !== 'CANCELED' || order.orderId !== state.attempt?.request.orderId) return invalid(state, event, 'NOT_THE_CANCELED_ORDER');
      return done({ ...state, status: S.CANCELED, outcome: { kind: 'CANCELED', order, replayed: event.replayed === true } });
    }
    case 'FAILED': {
      if (state.status !== S.CANCELLING) return invalid(state, event, 'NOT_CANCELLING');
      const outcome = classifyCancelFailure(event.error);
      return done({ ...state, status: S[outcome.kind], outcome });
    }
    case 'RECOVER':
      if (state.status !== S.OUTCOME_UNCERTAIN) return invalid(state, event, 'NOT_UNCERTAIN');
      if (!state.attempt) return invalid(state, event, 'NO_ATTEMPT');
      return done({ status: S.RECOVERING, draft: null, attempt: state.attempt, outcome: { kind: 'RECOVERING', previous: state.outcome }, recoveries: state.recoveries + 1 });
    case 'RECOVERED': {
      if (state.status !== S.RECOVERING) return invalid(state, event, 'NOT_RECOVERING');
      const result = event.result;
      if (result?.kind === 'CANCELED' && result.order && result.order.status === 'CANCELED' && result.order.orderId === state.attempt?.request.orderId) {
        return done({ ...state, status: S.CANCELED, outcome: { kind: 'CANCELED', order: result.order, replayed: false, recovered: true, source: result.source, lookup: result.lookup } });
      }
      if (result?.kind === 'REJECTED') return done({ ...state, status: S.REJECTED, outcome: { ...result, recovered: true } });
      if (result?.kind === 'OUTCOME_UNCERTAIN') return done({ ...state, status: S.OUTCOME_UNCERTAIN, outcome: { ...result, recoveryAttempts: state.recoveries } });
      return invalid(state, event, 'RESULT_NOT_VALID');
    }
    case 'RECOVERY_FAILED': {
      if (state.status !== S.RECOVERING) return invalid(state, event, 'NOT_RECOVERING');
      const base = decideCancelRecovery({ failure: classifyCancelRecoveryFailure(event.error), lookup: event.lookup ?? null });
      return done({ ...state, status: S.OUTCOME_UNCERTAIN, outcome: { ...base, recoveryAttempts: state.recoveries } });
    }
    case 'DISMISS':
      if (![S.CANCELED, S.REJECTED, S.AUTH_REQUIRED].includes(state.status)) return invalid(state, event, 'DISMISS_NOT_ALLOWED_HERE');
      return done(INITIAL_CANCELLATION);
    default:
      return invalid(state, event, 'UNKNOWN_EVENT');
  }
}
