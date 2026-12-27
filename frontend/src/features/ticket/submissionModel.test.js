import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODES } from '../../services/appError.js';
import { buildPlaceOrderRequest } from '../../utils/placeOrderContract.js';
import { canAbandon, canResend, canRetry, classifyLookupFailure, classifyRecoveryFailure, classifySubmissionFailure, createAttempt, decideRecovery, INITIAL_SUBMISSION, restoredSubmission, RETRYABLE_REJECTIONS, SUBMISSION_STATUS as S, transition } from './submissionModel.js';

const K1 = '11111111-1111-4111-8111-111111111111';
const K2 = '22222222-2222-4222-8222-222222222222';
const request = (over = {}) => buildPlaceOrderRequest({ accountId: 1, paperRunId: 2, instrumentId: 3, side: 'BUY', price: '5500.00', shares: '500', ...over }).request;
const context = { key: '4:1:2', authGeneration: 4, accountId: 1, runId: 2 };
const attemptOf = (key = K1, over = {}) => createAttempt({ key, request: request(over), context });
const api = (status, code, extra = {}) => new AppError('raw server text that must never be shown', { status, code, requestId: 'req-1', ...extra });
const order = { orderId: 1000, status: 'PENDING_ACK', reservedCash: '551000.00' };

const submitting = (attempt = attemptOf()) => transition(INITIAL_SUBMISSION, { type: 'BEGIN', attempt }).state;

describe('createAttempt: the attempt binds the key, the exact request and the context', () => {
  it('holds the key, the request, its fingerprint and the context, frozen', () => {
    const attempt = attemptOf();
    expect(attempt).toMatchObject({ key: K1, contextKey: '4:1:2', authGeneration: 4, accountId: 1, runId: 2 });
    expect(attempt.request).toEqual(request());
    expect(typeof attempt.fingerprint).toBe('string');
    expect(Object.isFrozen(attempt)).toBe(true);
  });
  it.each([['not a UUID key', () => createAttempt({ key: 'abc', request: request(), context })],
    ['a request that is not a PlaceOrderRequest', () => createAttempt({ key: K1, request: { ...request(), status: 'FILLED' }, context })],
    ['a request for another account', () => createAttempt({ key: K1, request: request({ accountId: 9 }), context })],
    ['a request for another run', () => createAttempt({ key: K1, request: request({ paperRunId: 9 }), context })],
    ['no context', () => createAttempt({ key: K1, request: request(), context: null })],
    ['a context without a generation', () => createAttempt({ key: K1, request: request(), context: { ...context, authGeneration: 'x' } })],
  ])('throws for %s', (_name, make) => expect(make).toThrow(TypeError));
});

describe('classifySubmissionFailure: only what the contract establishes is definite', () => {
  it.each([
    [api(400, 'VALIDATION_FAILED'), 'REJECTED', 'INPUT'],
    [api(400, 'MALFORMED_JSON'), 'REJECTED', 'INPUT'],
    [api(404, 'ACCOUNT_NOT_FOUND'), 'REJECTED', 'CONTEXT'],
    [api(404, 'PAPER_RUN_NOT_FOUND'), 'REJECTED', 'CONTEXT'],
    [api(404, 'INSTRUMENT_NOT_FOUND'), 'REJECTED', 'CONTEXT'],
    [api(409, 'INSUFFICIENT_BUYING_POWER'), 'REJECTED', 'FUNDS'],
    [api(409, 'INSUFFICIENT_SHARES'), 'REJECTED', 'FUNDS'],
    [api(409, 'PAPER_RUN_CLOSED'), 'REJECTED', 'CONTEXT'],
    [api(409, 'IDEMPOTENCY_KEY_REUSED'), 'REJECTED', 'KEY_CONFLICT'],
    [api(503, 'SERVICE_PAUSED', { retryAfterSeconds: 10 }), 'REJECTED', 'UNAVAILABLE_NOW'],
    [api(503, 'DATABASE_BUSY', { retryAfterSeconds: 2 }), 'REJECTED', 'UNAVAILABLE_NOW'],
    [api(429, 'TOO_MANY_REQUESTS', { retryAfterSeconds: 30 }), 'REJECTED', 'UNAVAILABLE_NOW'],
    [api(503, 'SETTLEMENT_CALENDAR_MISSING'), 'REJECTED', 'UNAVAILABLE_NOW'],
  ])('%#: status %s -> %s (%s)', (error, kind, category) => {
    expect(classifySubmissionFailure(error)).toMatchObject({ kind, category, status: error.status, code: error.code });
  });
  it.each([[api(401, 'AUTH_REQUIRED')], [api(401, 'TOKEN_EXPIRED')], [api(401, 'SESSION_ENDED')]])('%#: a 401 is AUTH_REQUIRED (the server checks the token before it does anything)', (error) => {
    expect(classifySubmissionFailure(error).kind).toBe('AUTH_REQUIRED');
  });
  it.each([
    [ERROR_CODES.REQUEST_TIMEOUT, 'TIMEOUT'], [ERROR_CODES.NETWORK_ERROR, 'NETWORK'], [ERROR_CODES.REQUEST_ABORTED, 'ABORTED'], [ERROR_CODES.INVALID_RESPONSE, 'UNREADABLE_RESPONSE'],
    ['OUTCOME_UNCONFIRMED', 'OUTCOME_UNCONFIRMED'], ['REQUEST_IN_PROGRESS', 'IN_PROGRESS'],
  ])('%s with outcomeUncertain is OUTCOME_UNCERTAIN (%s), never a failure', (code, reason) => {
    const result = classifySubmissionFailure(api(code === 'OUTCOME_UNCONFIRMED' ? 503 : code === 'REQUEST_IN_PROGRESS' ? 409 : null, code, { outcomeUncertain: true }));
    expect(result).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason, code });
  });
  it.each([
    ['an unknown 409 code', api(409, 'SOMETHING_NEW')], ['an unknown 503 code', api(503, 'SOMETHING_NEW')], ['a plain 500', api(500, 'INTERNAL_ERROR')], ['a 403 (not in the contract of this route)', api(403, 'FORBIDDEN')],
    ['an unknown 404', api(404, 'NOT_THERE')], ['a 502 page', api(502, ERROR_CODES.NON_JSON_ERROR_RESPONSE)], ['a 200-range oddity', api(204, 'X')],
  ])('%s is OUTCOME_UNCERTAIN("UNRECOGNIZED"): an unfamiliar answer is never made a definite failure', (_name, error) => {
    expect(classifySubmissionFailure(error)).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason: 'UNRECOGNIZED' });
  });
  it('a value that is not an AppError (a thrown string, a TypeError) is OUTCOME_UNCERTAIN as well', () => {
    for (const value of ['boom', new TypeError('x'), null, undefined]) expect(classifySubmissionFailure(value).kind).toBe('OUTCOME_UNCERTAIN');
  });
  it('a request that never left (INVALID_REQUEST, or a context that changed before sending) is REJECTED("NOT_SENT"), not uncertain', () => {
    expect(classifySubmissionFailure(api(null, ERROR_CODES.INVALID_REQUEST))).toMatchObject({ kind: 'REJECTED', category: 'NOT_SENT' });
    expect(classifySubmissionFailure(api(null, ERROR_CODES.REQUEST_ABORTED))).toMatchObject({ kind: 'REJECTED', category: 'NOT_SENT' });
  });
  it('the result is data only: the raw server message never appears in it', () => {
    for (const error of [api(400, 'VALIDATION_FAILED'), api(500, 'INTERNAL_ERROR'), api(401, 'AUTH_REQUIRED')]) {
      expect(JSON.stringify(classifySubmissionFailure(error))).not.toContain('raw server text');
    }
  });
});

describe('transition: the only way a state changes', () => {
  it('IDLE --BEGIN--> SUBMITTING with the attempt and no outcome', () => {
    const result = transition(INITIAL_SUBMISSION, { type: 'BEGIN', attempt: attemptOf() });
    expect(result.ok).toBe(true);
    expect(result.state).toMatchObject({ status: S.SUBMITTING, outcome: null });
    expect(result.state.attempt.key).toBe(K1);
    expect(Object.isFrozen(result.state)).toBe(true);
  });
  it('SUBMITTING --SUCCEEDED--> ACCEPTED: the order is RECEIVED, not executed (executed:false), and a replay is flagged', () => {
    const next = transition(submitting(), { type: 'SUCCEEDED', order, replayed: true });
    expect(next.state.status).toBe(S.ACCEPTED);
    expect(next.state.outcome).toEqual({ kind: 'ACCEPTED', order, replayed: true, executed: false });
    expect(transition(submitting(), { type: 'SUCCEEDED', order }).state.outcome.replayed).toBe(false);
  });
  it('ACCEPTED never claims funds are reserved by itself: the outcome carries only the order as the server gave it', () => {
    const outcome = transition(submitting(), { type: 'SUCCEEDED', order: { orderId: 1, status: 'QUEUED', reservedCash: null } }).state.outcome;
    expect(Object.keys(outcome).sort()).toEqual(['executed', 'kind', 'order', 'replayed']);
  });
  it.each([
    [api(409, 'INSUFFICIENT_BUYING_POWER'), S.REJECTED], [api(400, 'VALIDATION_FAILED'), S.REJECTED], [api(401, 'TOKEN_EXPIRED'), S.AUTH_REQUIRED],
    [api(null, ERROR_CODES.REQUEST_TIMEOUT, { outcomeUncertain: true }), S.OUTCOME_UNCERTAIN], [api(500, 'INTERNAL_ERROR'), S.OUTCOME_UNCERTAIN],
  ])('SUBMITTING --FAILED %#--> %s', (error, status) => {
    expect(transition(submitting(), { type: 'FAILED', error }).state.status).toBe(status);
  });
  it('an uncertain outcome is never labeled failed or rejected, and a rejection never accepted', () => {
    const uncertain = transition(submitting(), { type: 'FAILED', error: api(null, ERROR_CODES.NETWORK_ERROR, { outcomeUncertain: true }) }).state;
    expect([S.REJECTED, S.ACCEPTED]).not.toContain(uncertain.status);
    const rejected = transition(submitting(), { type: 'FAILED', error: api(409, 'INSUFFICIENT_SHARES') }).state;
    expect(rejected.status).not.toBe(S.ACCEPTED);
    expect(rejected.outcome.kind).toBe('REJECTED');
  });
  it('the attempt (and its key) is kept through every outcome', () => {
    for (const event of [{ type: 'SUCCEEDED', order }, { type: 'FAILED', error: api(400, 'VALIDATION_FAILED') }, { type: 'FAILED', error: api(null, ERROR_CODES.REQUEST_TIMEOUT, { outcomeUncertain: true }) }]) {
      expect(transition(submitting(), event).state.attempt.key).toBe(K1);
    }
  });

  describe('invalid transitions are refused (the old state stays)', () => {
    const accepted = transition(submitting(), { type: 'SUCCEEDED', order }).state;
    const rejected = transition(submitting(), { type: 'FAILED', error: api(409, 'INSUFFICIENT_SHARES') }).state;
    const auth = transition(submitting(), { type: 'FAILED', error: api(401, 'TOKEN_EXPIRED') }).state;
    const uncertain = transition(submitting(), { type: 'FAILED', error: api(null, ERROR_CODES.REQUEST_TIMEOUT, { outcomeUncertain: true }) }).state;
    it('no second BEGIN while SUBMITTING (one request at a time)', () => {
      expect(transition(submitting(), { type: 'BEGIN', attempt: attemptOf(K2) })).toMatchObject({ ok: false, reason: 'BEGIN_NOT_ALLOWED_HERE', from: S.SUBMITTING });
      expect(transition(submitting(), { type: 'BEGIN', attempt: attemptOf(K1) }).ok).toBe(false);
    });
    it('no BEGIN after ACCEPTED (dismiss first) and none after OUTCOME_UNCERTAIN (no retry, no new key)', () => {
      expect(transition(accepted, { type: 'BEGIN', attempt: attemptOf(K2) }).ok).toBe(false);
      expect(transition(uncertain, { type: 'BEGIN', attempt: attemptOf(K1) }).ok).toBe(false);
      expect(transition(uncertain, { type: 'BEGIN', attempt: attemptOf(K2) }).ok).toBe(false);
    });
    it('SUCCEEDED and FAILED only from SUBMITTING', () => {
      for (const state of [INITIAL_SUBMISSION, accepted, rejected, auth, uncertain]) {
        expect(transition(state, { type: 'SUCCEEDED', order }).ok).toBe(false);
        expect(transition(state, { type: 'FAILED', error: api(400, 'X') }).ok).toBe(false);
      }
    });
    it('SUCCEEDED needs an order', () => {
      expect(transition(submitting(), { type: 'SUCCEEDED', order: null })).toMatchObject({ ok: false, reason: 'NO_ORDER' });
      expect(transition(submitting(), { type: 'SUCCEEDED' }).ok).toBe(false);
    });
    it('DISMISS is allowed from ACCEPTED, REJECTED and AUTH_REQUIRED, and NOT from OUTCOME_UNCERTAIN, SUBMITTING or IDLE (the key of an order that may exist is not thrown away)', () => {
      for (const state of [accepted, rejected, auth]) expect(transition(state, { type: 'DISMISS' }).state).toEqual(INITIAL_SUBMISSION);
      for (const state of [uncertain, submitting(), INITIAL_SUBMISSION]) expect(transition(state, { type: 'DISMISS' }).ok).toBe(false);
    });
    it('an unknown or missing event is refused', () => {
      for (const event of [{ type: 'RESET' }, { type: 'CANCEL' }, { type: 'RESUBMIT' }, { type: 'SKIP' }, {}, null, undefined]) expect(transition(INITIAL_SUBMISSION, event)).toMatchObject({ ok: false, reason: 'UNKNOWN_EVENT' });
    });
    it('the statuses are the six of 14b plus RECOVERING (14c); there is no automatic-retry or resubmit status', () => {
      expect(Object.keys(S)).toEqual(['IDLE', 'SUBMITTING', 'ACCEPTED', 'REJECTED', 'AUTH_REQUIRED', 'OUTCOME_UNCERTAIN', 'RECOVERING']);
    });
    it('an attempt that is not valid is refused: a mismatching fingerprint, a bad key, a bad request', () => {
      const good = attemptOf();
      for (const attempt of [{ ...good, fingerprint: 'x' }, { ...good, key: 'abc' }, { ...good, request: { ...good.request, status: 'FILLED' } }, null, undefined]) {
        expect(transition(INITIAL_SUBMISSION, { type: 'BEGIN', attempt })).toMatchObject({ ok: false, reason: 'ATTEMPT_NOT_VALID' });
      }
    });
  });

  describe('a key belongs to an INTENT, never to a payload (14c)', () => {
    const rejected = (key = K1, over = {}, code = 'INSUFFICIENT_SHARES', status = 409) => transition(submitting(attemptOf(key, over)), { type: 'FAILED', error: api(status, code) }).state;
    const authRequired = transition(submitting(), { type: 'FAILED', error: api(401, 'TOKEN_EXPIRED') }).state;
    it('BEGIN is a NEW intent: it needs a key that is not the key of the attempt before, EVEN FOR AN IDENTICAL PAYLOAD (two orders of the same instrument, side, quantity and price are two orders)', () => {
      expect(transition(rejected(), { type: 'BEGIN', attempt: attemptOf(K2) }).ok).toBe(true); // same payload, new key: fine
      expect(transition(rejected(), { type: 'BEGIN', attempt: attemptOf(K2, { shares: '600' }) }).ok).toBe(true);
      expect(transition(rejected(), { type: 'BEGIN', attempt: attemptOf(K1) })).toMatchObject({ ok: false, reason: 'NEW_INTENT_NEEDS_NEW_KEY' });
      expect(transition(rejected(), { type: 'BEGIN', attempt: attemptOf(K1, { shares: '600' }) })).toMatchObject({ ok: false, reason: 'NEW_INTENT_NEEDS_NEW_KEY' });
      expect(transition(authRequired, { type: 'BEGIN', attempt: attemptOf(K1) }).ok).toBe(false);
    });
    it('RETRY is the SAME intent: only AUTH_REQUIRED or a rejection that made nothing (NOT_SENT, UNAVAILABLE_NOW), only with exactly the attempt the state holds', () => {
      expect(RETRYABLE_REJECTIONS).toEqual(['NOT_SENT', 'UNAVAILABLE_NOW']);
      expect(transition(authRequired, { type: 'RETRY', attempt: attemptOf(K1) }).state).toMatchObject({ status: S.SUBMITTING, outcome: null });
      expect(transition(rejected(K1, {}, 'SERVICE_PAUSED', 503), { type: 'RETRY', attempt: attemptOf(K1) }).state.attempt.key).toBe(K1);
      expect(transition(authRequired, { type: 'RETRY', attempt: attemptOf(K2) })).toMatchObject({ ok: false, reason: 'RETRY_MUST_REUSE_ATTEMPT' });
      expect(transition(authRequired, { type: 'RETRY', attempt: attemptOf(K1, { shares: '600' }) })).toMatchObject({ ok: false, reason: 'RETRY_MUST_REUSE_ATTEMPT' });
    });
    it.each([['a stored refusal (FUNDS)', () => rejected()], ['a 400', () => rejected(K1, {}, 'VALIDATION_FAILED', 400)], ['IDLE', () => INITIAL_SUBMISSION],
      ['SUBMITTING', () => submitting()], ['ACCEPTED', () => transition(submitting(), { type: 'SUCCEEDED', order }).state],
      ['OUTCOME_UNCERTAIN', () => transition(submitting(), { type: 'FAILED', error: api(null, ERROR_CODES.REQUEST_TIMEOUT, { outcomeUncertain: true }) }).state]])('RETRY is not offered after %s', (_name, make) => {
      expect(transition(make(), { type: 'RETRY', attempt: attemptOf(K1) })).toMatchObject({ ok: false, reason: 'RETRY_NOT_ALLOWED_HERE' });
    });
  });
});

describe('recovery (14c): an explicit check of an uncertain attempt', () => {
  const uncertainState = (attempt = attemptOf()) => transition(submitting(attempt), { type: 'FAILED', error: api(null, ERROR_CODES.REQUEST_TIMEOUT, { outcomeUncertain: true }) }).state;
  const recovering = (state = uncertainState()) => transition(state, { type: 'RECOVER' }).state;
  const receiptOrder = { ...order, reservedCash: '551000.00', reservedQuantity: 0, estimatedFees: '1000.00', createdAt: '2026-12-17T04:00:00Z', orderId: 1000, status: 'PENDING_ACK' };

  it('OUTCOME_UNCERTAIN --RECOVER--> RECOVERING keeps the attempt (and its key), counts the check, and remembers what was known', () => {
    const next = transition(uncertainState(), { type: 'RECOVER' });
    expect(next.state).toMatchObject({ status: S.RECOVERING, recoveries: 1, outcome: { kind: 'RECOVERING', previous: { reason: 'TIMEOUT' } } });
    expect(next.state.attempt.key).toBe(K1);
    expect(transition(recovering(), { type: 'RECOVERED', result: { kind: 'OUTCOME_UNCERTAIN', reason: 'RECEIPT_NOT_FOUND' } }).state.recoveries).toBe(1);
  });
  it('RECOVER is allowed only from OUTCOME_UNCERTAIN (never from IDLE, SUBMITTING, ACCEPTED, REJECTED, AUTH_REQUIRED or RECOVERING)', () => {
    for (const state of [INITIAL_SUBMISSION, submitting(), transition(submitting(), { type: 'SUCCEEDED', order }).state, transition(submitting(), { type: 'FAILED', error: api(409, 'INSUFFICIENT_SHARES') }).state,
      transition(submitting(), { type: 'FAILED', error: api(401, 'TOKEN_EXPIRED') }).state, recovering()]) {
      expect(transition(state, { type: 'RECOVER' })).toMatchObject({ ok: false, reason: 'NOT_UNCERTAIN' });
    }
  });
  it('RECOVERED and RECOVERY_FAILED only from RECOVERING', () => {
    for (const state of [INITIAL_SUBMISSION, submitting(), uncertainState()]) {
      expect(transition(state, { type: 'RECOVERED', result: { kind: 'ACCEPTED', order: receiptOrder } })).toMatchObject({ ok: false, reason: 'NOT_RECOVERING' });
      expect(transition(state, { type: 'RECOVERY_FAILED', error: api(404, 'REQUEST_NOT_FOUND') })).toMatchObject({ ok: false, reason: 'NOT_RECOVERING' });
    }
  });
  it('no new intent, no retry and no dismiss while RECOVERING: the key is held', () => {
    const state = recovering();
    expect(transition(state, { type: 'BEGIN', attempt: attemptOf(K2) }).ok).toBe(false);
    expect(transition(state, { type: 'RETRY', attempt: attemptOf(K1) }).ok).toBe(false);
    expect(transition(state, { type: 'DISMISS' }).ok).toBe(false);
  });
  it('RECOVERED ACCEPTED: accepted for processing, recovered:true, executed:false, with where the evidence came from', () => {
    const next = transition(recovering(), { type: 'RECOVERED', result: { kind: 'ACCEPTED', order: receiptOrder, source: 'RECEIPT', lookup: 'UNAVAILABLE' } }).state;
    expect(next.status).toBe(S.ACCEPTED);
    expect(next.outcome).toEqual({ kind: 'ACCEPTED', order: receiptOrder, replayed: false, executed: false, recovered: true, source: 'RECEIPT', lookup: 'UNAVAILABLE' });
    expect(next.attempt.key).toBe(K1);
  });
  it('RECOVERED REJECTED only with a rejection result; RECOVERED with anything else that is not a result is refused', () => {
    expect(transition(recovering(), { type: 'RECOVERED', result: { kind: 'REJECTED', category: 'FUNDS', code: 'INSUFFICIENT_SHARES', source: 'RECEIPT' } }).state).toMatchObject({ status: S.REJECTED, outcome: { recovered: true, category: 'FUNDS' } });
    for (const result of [null, undefined, {}, { kind: 'FAILED' }, { kind: 'ACCEPTED' }, { kind: 'ACCEPTED', order: {} }]) {
      expect(transition(recovering(), { type: 'RECOVERED', result })).toMatchObject({ ok: false, reason: 'RESULT_NOT_VALID' });
    }
  });
  it('RECOVERY_FAILED is ALWAYS OUTCOME_UNCERTAIN, whatever failed (a failed check proves nothing), and the attempt is kept', () => {
    for (const error of [api(404, 'REQUEST_NOT_FOUND'), api(401, 'TOKEN_EXPIRED'), api(null, ERROR_CODES.REQUEST_TIMEOUT), api(500, 'INTERNAL_ERROR'), new TypeError('x')]) {
      const next = transition(recovering(), { type: 'RECOVERY_FAILED', error }).state;
      expect(next.status).toBe(S.OUTCOME_UNCERTAIN);
      expect(next.attempt.key).toBe(K1);
      expect(next.outcome.recoveryAttempts).toBe(1);
    }
  });
  it('an uncertain attempt can be checked again, and every check is counted', () => {
    let state = uncertainState();
    for (let i = 1; i <= 3; i += 1) {
      state = transition(transition(state, { type: 'RECOVER' }).state, { type: 'RECOVERY_FAILED', error: api(404, 'REQUEST_NOT_FOUND') }).state;
      expect(state.recoveries).toBe(i);
    }
    expect(state.outcome.reason).toBe('RECEIPT_NOT_FOUND');
  });
  it('after an ACCEPTED or REJECTED recovery the attempt can be dismissed; after an uncertain one it can not', () => {
    const accepted = transition(recovering(), { type: 'RECOVERED', result: { kind: 'ACCEPTED', order: receiptOrder, source: 'RECEIPT', lookup: 'UNAVAILABLE' } }).state;
    expect(transition(accepted, { type: 'DISMISS' }).ok).toBe(true);
    const stillUncertain = transition(recovering(), { type: 'RECOVERY_FAILED', error: api(404, 'REQUEST_NOT_FOUND') }).state;
    expect(transition(stillUncertain, { type: 'DISMISS' }).ok).toBe(false);
  });
});

describe('classifyRecoveryFailure: a failed check is never a result', () => {
  it.each([
    [api(401, 'TOKEN_EXPIRED'), 'RECOVERY_AUTH_REQUIRED'], [api(404, 'REQUEST_NOT_FOUND'), 'RECEIPT_NOT_FOUND'], [api(200, ERROR_CODES.INVALID_RESPONSE), 'RECEIPT_UNREADABLE'],
    [api(null, ERROR_CODES.REQUEST_TIMEOUT), 'TIMEOUT'], [api(null, ERROR_CODES.NETWORK_ERROR), 'NETWORK'], [api(null, ERROR_CODES.REQUEST_ABORTED), 'ABORTED'],
    [api(503, 'DATABASE_BUSY', { retryAfterSeconds: 2 }), 'SERVER_UNAVAILABLE'], [api(500, 'INTERNAL_ERROR'), 'SERVER_UNAVAILABLE'], [api(404, 'SOMETHING_ELSE'), 'UNRECOGNIZED'], [api(400, 'VALIDATION_FAILED'), 'UNRECOGNIZED'],
  ])('%#: -> OUTCOME_UNCERTAIN(%s)', (error, reason) => {
    expect(classifyRecoveryFailure(error)).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason });
  });
  it('keeps what the server said about waiting (Retry-After) as data, and never the raw message; a non-AppError is UNRECOGNIZED', () => {
    const result = classifyRecoveryFailure(api(503, 'DATABASE_BUSY', { retryAfterSeconds: 2 }));
    expect(result.retryAfterSeconds).toBe(2);
    expect(JSON.stringify(result)).not.toContain('raw server text');
    expect(classifyRecoveryFailure('boom')).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason: 'UNRECOGNIZED' });
  });
  it('a lookup failure: 404 is MISSING, an answer that is not the order (or unreadable) is MISMATCH, anything else says nothing about the order (FAILED)', () => {
    expect(classifyLookupFailure(api(404, 'ORDER_NOT_FOUND'))).toBe('MISSING');
    expect(classifyLookupFailure(api(200, ERROR_CODES.INVALID_RESPONSE))).toBe('MISMATCH');
    for (const error of [api(null, ERROR_CODES.NETWORK_ERROR), api(500, 'INTERNAL_ERROR'), api(401, 'TOKEN_EXPIRED'), 'x']) expect(classifyLookupFailure(error)).toBe('FAILED');
  });
});

describe('decideRecovery: the only places a receipt becomes a result', () => {
  const full = { ...order, orderId: 1000, status: 'PENDING_ACK', reservedCash: '551000.00', reservedQuantity: 0, estimatedFees: '1000.00', createdAt: '2026-12-17T04:00:00Z' };
  const progressed = { orderId: 1000, status: 'WORKING', version: 2 };
  it('a COMPLETED receipt with the order confirmed by a lookup: ACCEPTED with the order as it is NOW and the reservation figures of the stored first answer', () => {
    const result = decideRecovery({ receipt: { outcome: 'COMPLETED', order: full, orderId: 1000 }, lookup: { status: 'CONFIRMED', order: progressed } });
    expect(result).toMatchObject({ kind: 'ACCEPTED', source: 'ORDER_LOOKUP', lookup: 'CONFIRMED', order: { orderId: 1000, status: 'WORKING', reservedCash: '551000.00', estimatedFees: '1000.00' } });
  });
  it('a COMPLETED receipt whose lookup could not answer (FAILED, or none) is still ACCEPTED: the receipt is the server\'s own record, and the lookup failing does not undo it', () => {
    for (const lookup of [{ status: 'FAILED' }, null, undefined]) {
      expect(decideRecovery({ receipt: { outcome: 'COMPLETED', order: full, orderId: 1000 }, lookup })).toMatchObject({ kind: 'ACCEPTED', source: 'RECEIPT', lookup: 'UNAVAILABLE', order: full });
    }
  });
  it('a COMPLETED receipt that points to a MISSING order, or to an order that does not match, is OUTCOME_UNCERTAIN, not accepted', () => {
    expect(decideRecovery({ receipt: { outcome: 'COMPLETED', order: full, orderId: 1000 }, lookup: { status: 'MISSING' } })).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason: 'RECEIPT_ORDER_MISSING' });
    expect(decideRecovery({ receipt: { outcome: 'COMPLETED', order: full, orderId: 1000 }, lookup: { status: 'MISMATCH' } })).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason: 'RECEIPT_ORDER_MISMATCH' });
  });
  it('a REJECTED receipt is a rejection only for a stored refusal the model knows; an unknown code stays uncertain', () => {
    expect(decideRecovery({ receipt: { outcome: 'REJECTED', httpStatus: 409, code: 'INSUFFICIENT_BUYING_POWER' } })).toMatchObject({ kind: 'REJECTED', category: 'FUNDS', source: 'RECEIPT' });
    expect(decideRecovery({ receipt: { outcome: 'REJECTED', httpStatus: 409, code: 'SOMETHING_NEW' } })).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason: 'UNRECOGNIZED' });
    expect(decideRecovery({ receipt: { outcome: 'REJECTED', httpStatus: 422, code: 'INSUFFICIENT_BUYING_POWER' } })).toMatchObject({ kind: 'OUTCOME_UNCERTAIN' });
  });
  it('nothing that is not a verified receipt becomes a result', () => {
    for (const receipt of [null, undefined, {}, { outcome: 'COMPLETED' }, { outcome: 'MAYBE' }]) expect(decideRecovery({ receipt }).kind).toBe('OUTCOME_UNCERTAIN');
  });
});

describe('Batch 14e: sending an uncertain attempt again, letting go of it, and restoring it', () => {
  const failed = (state, error) => transition(state, { type: 'FAILED', error });
  const uncertainState = () => failed(submitting(), new AppError('x', { code: ERROR_CODES.NETWORK_ERROR })).state;
  const checked = (reason) => {
    const recovering = transition(uncertainState(), { type: 'RECOVER' }).state;
    return { ...recovering, status: S.OUTCOME_UNCERTAIN, outcome: { kind: 'OUTCOME_UNCERTAIN', reason } };
  };
  it('only "no finished request with this key" allows a resend; any other uncertainty does not', () => {
    expect(canRetry(uncertainState())).toBe(false);
    const uncertain = uncertainState();
    expect(transition(uncertain, { type: 'RETRY', attempt: uncertain.attempt }).ok).toBe(false);
    for (const reason of ['IN_PROGRESS', 'RECEIPT_UNREADABLE', 'RECEIPT_ORDER_MISSING', 'SERVER_UNAVAILABLE', 'PAGE_RELOADED']) expect(canRetry(checked(reason)), reason).toBe(false);
    expect(canResend(checked('RECEIPT_NOT_FOUND'))).toBe(true);
  });
  it('the resend is the same attempt, and its success or its definite refusal counts as usual', () => {
    const before = checked('RECEIPT_NOT_FOUND');
    const again = transition(before, { type: 'RETRY', attempt: before.attempt });
    expect(again).toMatchObject({ ok: true, state: { status: S.SUBMITTING, resend: true } });
    expect(again.state.attempt).toBe(before.attempt);
    const refused = failed(again.state, api(409, 'INSUFFICIENT_BUYING_POWER')).state; // the server looks the key up first: a refusal means the first send made nothing
    expect(refused).toMatchObject({ status: S.REJECTED, outcome: { category: 'FUNDS' } });
    expect(refused).not.toHaveProperty('resend');
  });
  it.each([[api(401, 'TOKEN_EXPIRED'), 'RECOVERY_AUTH_REQUIRED'], [api(503, 'SERVICE_PAUSED'), 'SERVER_UNAVAILABLE'], [api(503, 'DATABASE_BUSY'), 'SERVER_UNAVAILABLE']])('an answer that speaks of the resend only (%#) never turns the attempt into "nothing was made"', (error, reason) => {
    const before = checked('RECEIPT_NOT_FOUND');
    const state = failed(transition(before, { type: 'RETRY', attempt: before.attempt }).state, error).state;
    expect(state).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { kind: 'OUTCOME_UNCERTAIN', reason } });
    expect(state.outcome).not.toHaveProperty('category');
    expect(canRetry(state)).toBe(false); // a new check first
  });
  it('letting go needs a check first, and is never possible for an attempt that is not uncertain', () => {
    expect(transition(uncertainState(), { type: 'ABANDON' }).ok).toBe(false);
    expect(canAbandon(checked('RECEIPT_NOT_FOUND'))).toBe(true);
    expect(transition(checked('RECEIPT_NOT_FOUND'), { type: 'ABANDON' }).state).toEqual(INITIAL_SUBMISSION);
    expect(transition(submitting(), { type: 'ABANDON' }).ok).toBe(false);
    expect(transition(INITIAL_SUBMISSION, { type: 'ABANDON' }).ok).toBe(false);
  });
  it('a restored attempt is uncertain, can only be checked, and keeps its key', () => {
    const state = restoredSubmission(attemptOf());
    expect(state).toMatchObject({ status: S.OUTCOME_UNCERTAIN, attempt: { key: K1 }, outcome: { reason: 'PAGE_RELOADED' }, recoveries: 0 });
    expect(canRetry(state) || canAbandon(state)).toBe(false);
    expect(transition(state, { type: 'RECOVER' }).ok).toBe(true);
    expect(transition(state, { type: 'BEGIN', attempt: attemptOf(K2) }).ok).toBe(false);
  });
});
