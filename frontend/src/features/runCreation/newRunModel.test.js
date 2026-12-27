// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODES } from '../../services/appError.js';
import { buildNewRunRequest } from '../../utils/newRunContract.js';
import { newRunContextOf } from './newRunContext.js';
import {
  assessNewRun, classifyRunFailure, classifyRunLookupFailure, classifyRunRecoveryFailure, createRunAttempt, decideRunRecovery, INITIAL_NEW_RUN, observationOfRuns, RUN_ELIGIBILITY as E, RUN_STATUS as S, transitionRun,
} from './newRunModel.js';

const K1 = '11111111-1111-4111-8111-111111111111';
const K2 = '22222222-2222-4222-8222-222222222222';
const context = newRunContextOf({ authGeneration: 1, accountId: 1, runId: 2 });
const place = { accountId: 1, runId: 2 };
const account = (over = {}) => ({ accountId: 1, status: 'ACTIVE', ...over });
const run = (over = {}) => ({ paperRunId: 2, status: 'ACTIVE', startedAt: '2026-12-01T01:30:00Z', ...over });
const request = (over = {}) => buildNewRunRequest({ accountId: 1, currentPaperRunId: 2, ...over }).request;
const draftOf = (over = {}) => ({ request: request(over), run: { paperRunId: over.currentPaperRunId ?? 2, startedAt: null }, assessment: { verdict: 'ELIGIBLE' } });
const attemptOf = (key = K1, over = {}) => createRunAttempt({ key, request: request(over), context: over.currentPaperRunId ? newRunContextOf({ authGeneration: 1, accountId: 1, runId: over.currentPaperRunId }) : context });
const created = (over = {}) => ({ accountId: 1, previousPaperRunId: 2, paperRunId: 3, startedAt: null, rulesVersion: null, startingCash: null, ...over });
const err = (status, code, extra = {}) => new AppError('x', { status, code, ...extra });

const confirming = (previous = null, over = {}) => transitionRun({ ...INITIAL_NEW_RUN, attempt: previous }, { type: 'OPEN', draft: draftOf(over) }).state;
const creating = (key = K1) => transitionRun(confirming(), { type: 'CONFIRM', attempt: attemptOf(key) }).state;
const rejectedBy = (code, status = 409, key = K1) => transitionRun(creating(key), { type: 'FAILED', error: err(status, code) }).state;
const uncertain = () => transitionRun(creating(), { type: 'FAILED', error: new AppError('x', { code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true }) }).state;
const recovering = () => transitionRun(uncertain(), { type: 'RECOVER' }).state;
const done = () => transitionRun(creating(), { type: 'SUCCEEDED', run: created() }).state;

describe('assessNewRun: whether the app may OFFER "Mulai run baru" (advisory; the server decides)', () => {
  it('an ACTIVE run on screen, of this account, is ELIGIBLE and carries the run to replace', () => {
    expect(assessNewRun({ account: account(), run: run(), context: place })).toEqual({ verdict: E.ELIGIBLE, reason: 'ACTIVE_RUN_ON_SCREEN', advisory: true, accountId: 1, currentPaperRunId: 2 });
  });
  it('an ARCHIVED run (already replaced) is INELIGIBLE: it can not be replaced again', () => {
    expect(assessNewRun({ account: account(), run: run({ status: 'ARCHIVED' }), context: place })).toMatchObject({ verdict: E.INELIGIBLE, reason: 'RUN_ARCHIVED' });
  });
  it('a run or account other than the context, an account known not to be ACTIVE: INELIGIBLE', () => {
    expect(assessNewRun({ account: account(), run: run({ paperRunId: 5 }), context: place })).toMatchObject({ verdict: E.INELIGIBLE, reason: 'OTHER_CONTEXT' });
    expect(assessNewRun({ account: account({ accountId: 9 }), run: run(), context: place })).toMatchObject({ verdict: E.INELIGIBLE, reason: 'OTHER_CONTEXT' });
    expect(assessNewRun({ account: account({ status: 'SUSPENDED' }), run: run(), context: place })).toMatchObject({ verdict: E.INELIGIBLE, reason: 'ACCOUNT_NOT_ACTIVE' });
  });
  it('an unknown run status is never assumed ACTIVE; stale data never implies permission', () => {
    for (const status of [undefined, null, 'SOMETHING']) expect(assessNewRun({ account: account(), run: run({ status }), context: place })).toMatchObject({ verdict: E.UNVERIFIED, reason: 'RUN_STATUS_UNKNOWN' });
    expect(assessNewRun({ account: account(), run: run(), context: place, stale: true })).toMatchObject({ verdict: E.UNVERIFIED, reason: 'STALE' });
  });
  it('no account, no run, or no context on screen is UNKNOWN', () => {
    expect(assessNewRun({ account: null, run: run(), context: place })).toMatchObject({ verdict: E.UNKNOWN, reason: 'NO_RUN' });
    expect(assessNewRun({ account: account(), run: null, context: place })).toMatchObject({ verdict: E.UNKNOWN });
    expect(assessNewRun({ account: account(), run: run(), context: { accountId: null, runId: 2 } })).toMatchObject({ verdict: E.UNKNOWN, reason: 'NO_CONTEXT' });
    expect(assessNewRun({})).toMatchObject({ verdict: E.UNKNOWN });
  });
  it('is advisory in every verdict, and never says anything about blockers (there is no endpoint that tells beforehand)', () => {
    for (const status of ['ACTIVE', 'ARCHIVED', undefined]) {
      const verdict = assessNewRun({ account: account(), run: run({ status }), context: place });
      expect(verdict.advisory).toBe(true);
      expect(JSON.stringify(verdict)).not.toMatch(/block|\bcount\b|orders/i);
    }
  });
});

describe('createRunAttempt', () => {
  it('binds the key, the request and the context, and freezes it', () => {
    expect(attemptOf()).toMatchObject({ key: K1, contextKey: context.key, authGeneration: 1, accountId: 1, runId: 2 });
    expect(Object.isFrozen(attemptOf())).toBe(true);
  });
  it('refuses a key that is not a UUID, a request that is not a new-run request, and a request for another account or run than the context', () => {
    expect(() => createRunAttempt({ key: 'nope', request: request(), context })).toThrow(TypeError);
    expect(() => createRunAttempt({ key: K1, request: { accountId: 1 }, context })).toThrow(TypeError);
    expect(() => createRunAttempt({ key: K1, request: request({ accountId: 9 }), context })).toThrow(/not for the account/);
    expect(() => createRunAttempt({ key: K1, request: request({ currentPaperRunId: 9 }), context })).toThrow(/not for the account/);
  });
});

describe('classifyRunFailure: what a failed POST means (as data; anything unknown is uncertain, never a definite failure)', () => {
  it.each([
    [409, 'RUN_RESET_BLOCKED', 'BLOCKED'],
    [409, 'PAPER_RUN_CLOSED', 'RUN_CLOSED'],
    [409, 'IDEMPOTENCY_KEY_REUSED', 'KEY_CONFLICT'],
    [409, 'ACCOUNT_NOT_ACTIVE', 'ACCOUNT_NOT_ACTIVE'],
    [404, 'ACCOUNT_NOT_FOUND', 'NOT_FOUND'],
    [404, 'PAPER_RUN_NOT_FOUND', 'NOT_FOUND'],
    [400, 'VALIDATION_FAILED', 'INPUT'],
    [503, 'DATABASE_BUSY', 'UNAVAILABLE_NOW'],
    [429, 'TOO_MANY_REQUESTS', 'UNAVAILABLE_NOW'],
    [503, 'SERVICE_UNAVAILABLE', 'UNAVAILABLE_NOW'],
    [503, 'SIMULATION_RULES_MISSING', 'UNAVAILABLE_NOW'],
  ])('%s %s is REJECTED (%s)', (status, code, category) => {
    expect(classifyRunFailure(err(status, code))).toMatchObject({ kind: 'REJECTED', category, code });
  });

  it('RUN_RESET_BLOCKED carries NO count, no blocker name and no order number (the details are not readable: RUN-11), even if the error had details', () => {
    const withDetails = new AppError('x', { status: 409, code: 'RUN_RESET_BLOCKED', details: { kind: 'array', fieldErrors: [{ location: null, field: 'OPEN_ORDERS', issue: null, message: '3' }], values: { count: 3 } } });
    const outcome = classifyRunFailure(withDetails);
    expect(outcome).toMatchObject({ kind: 'REJECTED', category: 'BLOCKED' });
    expect(JSON.stringify(outcome)).not.toMatch(/OPEN_ORDERS|count|\b3\b/);
    expect(Object.keys(outcome).sort()).toEqual(['category', 'code', 'kind', 'requestId', 'retryAfterSeconds', 'status']);
  });

  it('a 401 is AUTH_REQUIRED', () => {
    expect(classifyRunFailure(err(401, 'TOKEN_EXPIRED'))).toMatchObject({ kind: 'AUTH_REQUIRED', code: 'TOKEN_EXPIRED' });
  });

  it.each([
    [ERROR_CODES.REQUEST_TIMEOUT, 'TIMEOUT'], [ERROR_CODES.NETWORK_ERROR, 'NETWORK'], [ERROR_CODES.REQUEST_ABORTED, 'ABORTED'], [ERROR_CODES.INVALID_RESPONSE, 'UNREADABLE_RESPONSE'],
    ['OUTCOME_UNCONFIRMED', 'OUTCOME_UNCONFIRMED'], ['REQUEST_IN_PROGRESS', 'IN_PROGRESS'],
  ])('an uncertain %s is OUTCOME_UNCERTAIN (%s), never a failure', (code, reason) => {
    expect(classifyRunFailure(err(null, code, { outcomeUncertain: true }))).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason });
  });

  it('a request that never left is REJECTED NOT_SENT', () => {
    expect(classifyRunFailure(err(null, ERROR_CODES.INVALID_REQUEST))).toMatchObject({ kind: 'REJECTED', category: 'NOT_SENT' });
    expect(classifyRunFailure(err(null, ERROR_CODES.REQUEST_ABORTED))).toMatchObject({ kind: 'REJECTED', category: 'NOT_SENT' });
  });

  it('anything not listed is OUTCOME_UNCERTAIN UNRECOGNIZED: a 500, an unfamiliar 409, a 404 with another code, a plain Error', () => {
    for (const failure of [err(500, 'INTERNAL_ERROR'), err(409, 'SOMETHING_NEW'), err(404, 'ORDER_NOT_FOUND'), new Error('x'), 'text', null]) {
      expect(classifyRunFailure(failure)).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason: 'UNRECOGNIZED' });
    }
  });

  it('carries no raw server message', () => {
    expect(JSON.stringify(classifyRunFailure(err(409, 'RUN_RESET_BLOCKED', { requestId: 'r-1' })))).not.toMatch(/message|The run/);
  });
});

describe('recovery classification: a failed check proves nothing about the run', () => {
  it.each([
    [err(404, 'REQUEST_NOT_FOUND'), 'RECEIPT_NOT_FOUND'], [err(401, 'TOKEN_EXPIRED'), 'RECOVERY_AUTH_REQUIRED'], [err(200, ERROR_CODES.INVALID_RESPONSE), 'RECEIPT_UNREADABLE'],
    [err(null, ERROR_CODES.REQUEST_TIMEOUT), 'TIMEOUT'], [err(null, ERROR_CODES.NETWORK_ERROR), 'NETWORK'], [err(null, ERROR_CODES.REQUEST_ABORTED), 'ABORTED'],
    [err(503, 'SERVICE_UNAVAILABLE'), 'SERVER_UNAVAILABLE'], [err(418, 'TEAPOT'), 'UNRECOGNIZED'], [new Error('x'), 'UNRECOGNIZED'],
  ])('%#: OUTCOME_UNCERTAIN %s', (error, reason) => {
    expect(classifyRunRecoveryFailure(error)).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason });
  });
  it('a failure of the account read is MISSING (404), MISMATCH or FAILED', () => {
    expect(classifyRunLookupFailure(err(404, 'ACCOUNT_NOT_FOUND'))).toBe('MISSING');
    expect(classifyRunLookupFailure(err(200, ERROR_CODES.INVALID_RESPONSE))).toBe('MISMATCH');
    expect(classifyRunLookupFailure(err(null, ERROR_CODES.NETWORK_ERROR))).toBe('FAILED');
    expect(classifyRunLookupFailure(new Error('x'))).toBe('FAILED');
  });
});

describe('decideRunRecovery: only a RECEIPT says this request started the run', () => {
  const receiptDone = { outcome: 'COMPLETED', run: created() };
  const runsOf = (...items) => ({ accountId: 1, runs: items });
  const ok = runsOf({ paperRunId: 2, status: 'ARCHIVED' }, { paperRunId: 3, status: 'ACTIVE' });

  it('a COMPLETED receipt and the account agreeing (the new run listed, the replaced run ARCHIVED): CREATED, source RECEIPT_AND_ACCOUNT', () => {
    expect(decideRunRecovery({ receipt: receiptDone, lookup: { status: 'CONFIRMED', account: ok } })).toMatchObject({ kind: 'CREATED', source: 'RECEIPT_AND_ACCOUNT', lookup: 'CONFIRMED' });
  });
  it('a new run that a LATER reset has already archived is not a contradiction', () => {
    expect(decideRunRecovery({ receipt: receiptDone, lookup: { status: 'CONFIRMED', account: runsOf({ paperRunId: 2, status: 'ARCHIVED' }, { paperRunId: 3, status: 'ARCHIVED' }, { paperRunId: 4, status: 'ACTIVE' }) } }).kind).toBe('CREATED');
  });
  it('a COMPLETED receipt whose account read failed to answer is still CREATED, from the receipt (lookup UNAVAILABLE)', () => {
    expect(decideRunRecovery({ receipt: receiptDone, lookup: { status: 'FAILED' } })).toMatchObject({ kind: 'CREATED', source: 'RECEIPT', lookup: 'UNAVAILABLE', account: null });
    expect(decideRunRecovery({ receipt: receiptDone })).toMatchObject({ kind: 'CREATED', lookup: 'UNAVAILABLE' });
  });
  it('a receipt whose account is missing or is another account stays uncertain', () => {
    expect(decideRunRecovery({ receipt: receiptDone, lookup: { status: 'MISSING' } })).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason: 'RECEIPT_ACCOUNT_MISSING' });
    expect(decideRunRecovery({ receipt: receiptDone, lookup: { status: 'MISMATCH' } })).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason: 'RECEIPT_ACCOUNT_MISMATCH' });
  });
  it('a receipt that says the run was started while the account does not list it, or still shows the replaced run ACTIVE, is a CONTRADICTION: nothing is decided; the reading is an observation', () => {
    for (const account_ of [runsOf({ paperRunId: 2, status: 'ARCHIVED' }), runsOf({ paperRunId: 2, status: 'ACTIVE' }, { paperRunId: 3, status: 'ACTIVE' }), runsOf({ paperRunId: 3, status: 'ACTIVE' })]) {
      const verdict = decideRunRecovery({ receipt: receiptDone, lookup: { status: 'CONFIRMED', account: account_ } });
      expect(verdict).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason: 'RECEIPT_ACCOUNT_CONTRADICTS' });
      expect(verdict.observation).toBeDefined();
    }
  });
  it('a stored refusal is REJECTED (source RECEIPT) with its category; an unknown stored code is uncertain', () => {
    expect(decideRunRecovery({ receipt: { outcome: 'REJECTED', httpStatus: 409, code: 'RUN_RESET_BLOCKED' } })).toMatchObject({ kind: 'REJECTED', category: 'BLOCKED', source: 'RECEIPT' });
    expect(decideRunRecovery({ receipt: { outcome: 'REJECTED', httpStatus: 409, code: 'PAPER_RUN_CLOSED' } })).toMatchObject({ kind: 'REJECTED', category: 'RUN_CLOSED' });
    expect(decideRunRecovery({ receipt: { outcome: 'REJECTED', httpStatus: 409, code: 'SOMETHING_NEW' } })).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason: 'UNRECOGNIZED' });
  });
  it('a receipt that is not usable is uncertain', () => {
    for (const receipt of [{ outcome: 'COMPLETED' }, { outcome: 'COMPLETED', run: {} }, { outcome: 'PENDING' }]) expect(decideRunRecovery({ receipt })).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason: 'RECEIPT_UNREADABLE' });
  });
  it('WITHOUT a receipt, another run being ACTIVE now is only an observation: it is NOT "created" (another tab or request may have started it); the old run still active is NOT "failed"', () => {
    const failure = classifyRunRecoveryFailure(err(404, 'REQUEST_NOT_FOUND'));
    const replaced = decideRunRecovery({ failure, request: request(), lookup: { status: 'CONFIRMED', account: ok } });
    expect(replaced).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason: 'RECEIPT_NOT_FOUND', observation: { activeRunId: 3, replacedRunStatus: 'ARCHIVED' } });
    expect(replaced.kind).not.toBe('CREATED');
    const same = decideRunRecovery({ failure, request: request(), lookup: { status: 'CONFIRMED', account: runsOf({ paperRunId: 2, status: 'ACTIVE' }) } });
    expect(same).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', observation: { activeRunId: 2, replacedRunStatus: 'ACTIVE' } });
    expect(same.kind).not.toBe('REJECTED');
  });
  it('an observation holds identities and statuses only: no cash, no position, no performance', () => {
    expect(Object.keys(observationOfRuns(ok, request())).sort()).toEqual(['activeRunId', 'replacedRunStatus', 'runCount']);
    expect(observationOfRuns({ runs: [] }, request())).toEqual({ activeRunId: null, replacedRunStatus: null, runCount: 0 });
  });
});

describe('the state machine: legal transitions', () => {
  it('IDLE -> CONFIRMING (OPEN, no key yet) -> CLOSE -> IDLE', () => {
    const opened = transitionRun(INITIAL_NEW_RUN, { type: 'OPEN', draft: draftOf() });
    expect(opened.state).toMatchObject({ status: S.CONFIRMING, attempt: null });
    expect(JSON.stringify(opened.state)).not.toContain(K1);
    expect(transitionRun(opened.state, { type: 'CLOSE' }).state).toEqual(INITIAL_NEW_RUN);
  });
  it('CONFIRMING -> CREATING (CONFIRM with a new key) -> CREATED (SUCCEEDED with the new run of this attempt)', () => {
    expect(creating().status).toBe(S.CREATING);
    expect(done()).toMatchObject({ status: S.CREATED, outcome: { kind: 'CREATED', replayed: false, run: { paperRunId: 3, previousPaperRunId: 2 } } });
  });
  it('CREATING -> REJECTED | AUTH_REQUIRED | OUTCOME_UNCERTAIN (FAILED)', () => {
    expect(rejectedBy('RUN_RESET_BLOCKED').status).toBe(S.REJECTED);
    expect(transitionRun(creating(), { type: 'FAILED', error: err(401, 'TOKEN_EXPIRED') }).state.status).toBe(S.AUTH_REQUIRED);
    expect(uncertain().status).toBe(S.OUTCOME_UNCERTAIN);
  });
  it('OUTCOME_UNCERTAIN -> RECOVERING (counts) -> CREATED | REJECTED | OUTCOME_UNCERTAIN', () => {
    const now = recovering();
    expect(now).toMatchObject({ status: S.RECOVERING, recoveries: 1 });
    expect(transitionRun(now, { type: 'RECOVERED', result: { kind: 'CREATED', run: created(), source: 'RECEIPT', lookup: 'UNAVAILABLE' } }).state).toMatchObject({ status: S.CREATED, outcome: { recovered: true } });
    expect(transitionRun(now, { type: 'RECOVERED', result: { kind: 'REJECTED', category: 'BLOCKED' } }).state).toMatchObject({ status: S.REJECTED, outcome: { recovered: true } });
    expect(transitionRun(now, { type: 'RECOVERED', result: { kind: 'OUTCOME_UNCERTAIN', reason: 'RECEIPT_NOT_FOUND' } }).state).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { recoveryAttempts: 1 } });
    const failed = transitionRun(now, { type: 'RECOVERY_FAILED', error: err(404, 'REQUEST_NOT_FOUND'), lookup: { status: 'CONFIRMED', account: { accountId: 1, runs: [{ paperRunId: 3, status: 'ACTIVE' }] } } }).state;
    expect(failed).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'RECEIPT_NOT_FOUND', observation: { activeRunId: 3 } } });
  });
  it('RETRY: the SAME attempt after AUTH_REQUIRED or a retryable rejection', () => {
    const rejected = rejectedBy('DATABASE_BUSY', 503);
    expect(transitionRun(rejected, { type: 'RETRY', attempt: rejected.attempt }).state).toMatchObject({ status: S.CREATING, attempt: { key: K1 } });
    const auth = transitionRun(creating(), { type: 'FAILED', error: err(401, 'X') }).state;
    expect(transitionRun(auth, { type: 'RETRY', attempt: auth.attempt }).state.status).toBe(S.CREATING);
  });
  it('DISMISS from CREATED, REJECTED and AUTH_REQUIRED goes to IDLE', () => {
    for (const state of [done(), rejectedBy('RUN_RESET_BLOCKED'), transitionRun(creating(), { type: 'FAILED', error: err(401, 'X') }).state]) expect(transitionRun(state, { type: 'DISMISS' }).state).toEqual(INITIAL_NEW_RUN);
  });
  it('after BLOCKED the user may OPEN a new intent for the SAME run (the blockers may be gone): it holds the next CONFIRM to a NEW key', () => {
    const blocked = rejectedBy('RUN_RESET_BLOCKED');
    const reopened = transitionRun(blocked, { type: 'OPEN', draft: draftOf() }).state;
    expect(reopened).toMatchObject({ status: S.CONFIRMING, attempt: { key: K1 } });
    expect(transitionRun(reopened, { type: 'CONFIRM', attempt: attemptOf(K1) })).toMatchObject({ ok: false, reason: 'NEW_INTENT_NEEDS_NEW_KEY' });
    expect(transitionRun(reopened, { type: 'CONFIRM', attempt: attemptOf(K2) }).state).toMatchObject({ status: S.CREATING, attempt: { key: K2 } });
  });
});

describe('the state machine: what is refused', () => {
  const accepts = (state, event) => transitionRun(state, event).ok;

  it('OPEN only from IDLE, REJECTED, AUTH_REQUIRED; never twice, never while in flight, uncertain or done', () => {
    for (const state of [confirming(), creating(), uncertain(), recovering(), done()]) expect(transitionRun(state, { type: 'OPEN', draft: draftOf() })).toMatchObject({ ok: false, reason: 'OPEN_NOT_ALLOWED_HERE' });
  });
  it('a draft must be valid: a request for another run than the draft\'s, or no draft, is not opened', () => {
    expect(transitionRun(INITIAL_NEW_RUN, { type: 'OPEN', draft: { request: request(), run: { paperRunId: 7 } } })).toMatchObject({ ok: false, reason: 'DRAFT_NOT_VALID' });
    expect(transitionRun(INITIAL_NEW_RUN, { type: 'OPEN', draft: null })).toMatchObject({ ok: false, reason: 'DRAFT_NOT_VALID' });
    expect(transitionRun(INITIAL_NEW_RUN, { type: 'OPEN', draft: { request: { accountId: 1 }, run: { paperRunId: 2 } } })).toMatchObject({ ok: false });
  });
  it('after PAPER_RUN_CLOSED the SAME run can not be targeted again (it has been replaced); another run can', () => {
    const closed = rejectedBy('PAPER_RUN_CLOSED');
    expect(transitionRun(closed, { type: 'OPEN', draft: draftOf() })).toMatchObject({ ok: false, reason: 'CLOSED_RUN_CAN_NOT_BE_REPLACED_AGAIN' });
    expect(transitionRun(closed, { type: 'OPEN', draft: draftOf({ currentPaperRunId: 3 }) }).ok).toBe(true);
  });
  it('CONFIRM only from CONFIRMING, only with an attempt for the draft (same run), and not twice (no duplicate CREATING)', () => {
    expect(transitionRun(INITIAL_NEW_RUN, { type: 'CONFIRM', attempt: attemptOf() })).toMatchObject({ ok: false, reason: 'NOT_CONFIRMING' });
    expect(transitionRun(creating(), { type: 'CONFIRM', attempt: attemptOf(K2) })).toMatchObject({ ok: false, reason: 'NOT_CONFIRMING' });
    expect(transitionRun(confirming(), { type: 'CONFIRM', attempt: attemptOf(K1, { currentPaperRunId: 5 }) })).toMatchObject({ ok: false, reason: 'ATTEMPT_NOT_FOR_DRAFT' });
    expect(transitionRun(confirming(), { type: 'CONFIRM', attempt: { key: 'nope' } })).toMatchObject({ ok: false, reason: 'ATTEMPT_NOT_VALID' });
  });
  it('a changed currentPaperRunId can never reuse the key of the attempt before', () => {
    const reopened = transitionRun(rejectedBy('PAPER_RUN_CLOSED'), { type: 'OPEN', draft: draftOf({ currentPaperRunId: 3 }) }).state;
    expect(accepts(reopened, { type: 'CONFIRM', attempt: attemptOf(K1, { currentPaperRunId: 3 }) })).toBe(false);
    expect(accepts(reopened, { type: 'CONFIRM', attempt: attemptOf(K2, { currentPaperRunId: 3 }) })).toBe(true);
  });
  it('RETRY is refused after BLOCKED, RUN_CLOSED, ACCOUNT_NOT_ACTIVE, KEY_CONFLICT (stored: the same answer again), from CREATED, CREATING, uncertain and recovering, and with another key or request', () => {
    for (const code of ['RUN_RESET_BLOCKED', 'PAPER_RUN_CLOSED', 'ACCOUNT_NOT_ACTIVE', 'IDEMPOTENCY_KEY_REUSED']) {
      const refused = rejectedBy(code);
      expect(accepts(refused, { type: 'RETRY', attempt: refused.attempt }), code).toBe(false);
    }
    for (const state of [creating(), uncertain(), recovering(), done()]) expect(accepts(state, { type: 'RETRY', attempt: state.attempt })).toBe(false);
    const busy = rejectedBy('DATABASE_BUSY', 503);
    expect(transitionRun(busy, { type: 'RETRY', attempt: attemptOf(K2) })).toMatchObject({ ok: false, reason: 'RETRY_MUST_REUSE_ATTEMPT' });
  });
  it('an uncertain result has NO way to retry: the only way forward is RECOVER (no automatic retry, no new key)', () => {
    const state = uncertain();
    expect(accepts(state, { type: 'RETRY', attempt: state.attempt })).toBe(false);
    expect(accepts(state, { type: 'CONFIRM', attempt: attemptOf(K2) })).toBe(false);
    expect(accepts(state, { type: 'OPEN', draft: draftOf() })).toBe(false);
    expect(accepts(state, { type: 'RECOVER' })).toBe(true);
  });
  it('SUCCEEDED needs the new run of THIS attempt: its account, the run it replaced, and a different new run; a wrong answer is not success', () => {
    for (const bad of [created({ accountId: 9 }), created({ previousPaperRunId: 9 }), created({ paperRunId: 2 }), null, undefined]) {
      expect(transitionRun(creating(), { type: 'SUCCEEDED', run: bad }), JSON.stringify(bad)).toMatchObject({ ok: false, reason: 'NOT_THE_NEW_RUN' });
    }
    expect(transitionRun(confirming(), { type: 'SUCCEEDED', run: created() })).toMatchObject({ ok: false, reason: 'NOT_CREATING' });
    expect(transitionRun(INITIAL_NEW_RUN, { type: 'FAILED', error: err(409, 'X') })).toMatchObject({ ok: false, reason: 'NOT_CREATING' });
  });
  it('RECOVER only from OUTCOME_UNCERTAIN; RECOVERED/RECOVERY_FAILED only from RECOVERING; a malformed result is refused', () => {
    expect(accepts(rejectedBy('RUN_RESET_BLOCKED'), { type: 'RECOVER' })).toBe(false);
    expect(accepts(creating(), { type: 'RECOVER' })).toBe(false);
    expect(accepts(uncertain(), { type: 'RECOVERED', result: { kind: 'CREATED', run: created() } })).toBe(false);
    expect(accepts(uncertain(), { type: 'RECOVERY_FAILED', error: err(404, 'X') })).toBe(false);
    expect(transitionRun(recovering(), { type: 'RECOVERED', result: { kind: 'CREATED', run: created({ paperRunId: 2 }) } })).toMatchObject({ ok: false, reason: 'RESULT_NOT_VALID' });
    expect(transitionRun(recovering(), { type: 'RECOVERED', result: { kind: 'CREATED', run: created({ accountId: 9 }) } })).toMatchObject({ ok: false, reason: 'RESULT_NOT_VALID' });
    expect(transitionRun(recovering(), { type: 'RECOVERED', result: { kind: 'SOMETHING' } })).toMatchObject({ ok: false, reason: 'RESULT_NOT_VALID' });
  });
  it('DISMISS never silently loses an unresolved attempt: refused from CREATING, OUTCOME_UNCERTAIN, RECOVERING, CONFIRMING and IDLE', () => {
    for (const state of [creating(), uncertain(), recovering(), confirming(), INITIAL_NEW_RUN]) expect(transitionRun(state, { type: 'DISMISS' })).toMatchObject({ ok: false, reason: 'DISMISS_NOT_ALLOWED_HERE' });
  });
  it('CLOSE only from CONFIRMING; an unknown event is refused; a transition never changes the state it was given', () => {
    expect(transitionRun(creating(), { type: 'CLOSE' })).toMatchObject({ ok: false, reason: 'NOT_CONFIRMING' });
    expect(transitionRun(INITIAL_NEW_RUN, { type: 'EXPLODE' })).toMatchObject({ ok: false, reason: 'UNKNOWN_EVENT' });
    expect(transitionRun(INITIAL_NEW_RUN, undefined)).toMatchObject({ ok: false });
    const before = creating();
    const snapshot = JSON.stringify(before);
    transitionRun(before, { type: 'FAILED', error: err(409, 'RUN_RESET_BLOCKED') });
    expect(JSON.stringify(before)).toBe(snapshot);
  });
});

describe('newRunContextOf', () => {
  it('has no workspace generation: A -> B -> A finds the same key; account and run must both be known', () => {
    const a = newRunContextOf({ authGeneration: 1, accountId: 1, runId: 2 });
    expect(a.key).toBe('1:1:2');
    expect(newRunContextOf({ authGeneration: 1, accountId: 1, runId: 2 }).key).toBe(a.key);
    expect(newRunContextOf({ authGeneration: 1, accountId: null, runId: 2 })).toMatchObject({ key: '1:-:2', accountId: null });
    expect(newRunContextOf({ authGeneration: 1, accountId: 1, runId: 0 }).runId).toBeNull();
    expect(newRunContextOf({ authGeneration: 2, accountId: 1, runId: 2 }).key).not.toBe(a.key);
    expect(() => newRunContextOf({ authGeneration: -1, accountId: 1, runId: 2 })).toThrow(TypeError);
  });
});
