// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAuthTransport } from '../../services/authTransport.js';
import { readAuthSnapshot } from '../../services/authTransportSetup.js';
import { createHttpClient } from '../../services/httpClient.js';
import { createRunCreationApi } from '../../services/runCreationApi.js';
import { createRunCreationRecoveryApi } from '../../services/runCreationRecoveryApi.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { createNewRunMock, makeRun } from '../../test/newRunMock.js';
import { newIdempotencyKey } from '../../utils/idempotencyKey.js';
import { createNewRunController } from './newRunController.js';
import { RUN_STATUS as S } from './newRunModel.js';
import { newRunContextOf } from './newRunContext.js';

/**
 * The controller with the real service, HTTP client and auth transport against the isolated new-run mock (src/test/newRunMock.js; its directives are test mechanisms, not API guarantees). The context is read from the REAL auth store (the generation) plus a small
 * object the test changes by hand (account and run). Nothing here is customer runtime: no component and no route uses the controller.
 */
setupMockServer();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const signIn = (token = 'token-one') => useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: token }));
const account = (over = {}) => ({ accountId: 1, status: 'ACTIVE', ...over });
const onScreen = (over = {}) => ({ paperRunId: 2, status: 'ACTIVE', startedAt: '2026-12-01T01:30:00Z', ...over });

let place; // where the screen is: account and run
beforeEach(() => {
  place = { accountId: 1, runId: 2 };
  resetAuthStoreForTests();
  signIn();
});
afterEach(() => resetAuthStoreForTests());

const readContext = () => newRunContextOf({ authGeneration: useAuthStore.getState().generation, ...place });

function world({ newKey = vi.fn(newIdempotencyKey), timeoutMs, ...mockOptions } = {}) {
  const mock = createNewRunMock(mockOptions);
  server.use(...mock.handlers);
  const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1', timeoutMs }), getAuth: readAuthSnapshot });
  const reads = Object.freeze({ get: (path, options = {}) => transport.get(path, { ...options, auth: 'bearer' }) });
  const controller = createNewRunController({ api: createRunCreationApi(transport), recovery: createRunCreationRecoveryApi(reads), readContext, newKey });
  return { mock, controller, newKey };
}
const slowFirst = (ms = 120) => (call) => (call.index === 0 ? { delayMs: ms } : undefined);
const confirmed = async (w) => {
  expect(w.controller.open(account(), onScreen()).opened).toBe(true);
  return w.controller.confirm();
};
const runIds = (w) => w.mock.held.get(1).runs.map((run) => run.paperRunId);

describe('the happy path', () => {
  it('IDLE -> CONFIRMING (no key, nothing sent) -> CREATING -> CREATED, with the run the server answered with', async () => {
    const { controller, mock, newKey } = world();
    const seen = [];
    controller.subscribe(() => seen.push(controller.getState().status));
    expect(controller.getState().status).toBe(S.IDLE);
    expect(controller.open(account(), onScreen())).toMatchObject({ opened: true, assessment: { verdict: 'ELIGIBLE', currentPaperRunId: 2 } });
    expect(controller.getState()).toMatchObject({ status: S.CONFIRMING, attempt: null, draft: { request: { accountId: 1, currentPaperRunId: 2 } } });
    expect(newKey).not.toHaveBeenCalled(); // no key until the user confirms
    expect(mock.calls).toHaveLength(0); // nothing sent when only asking
    expect(await controller.confirm()).toEqual({ started: true });
    expect(seen).toEqual([S.CONFIRMING, S.CREATING, S.CREATED]);
    expect(controller.getState()).toMatchObject({ status: S.CREATED, outcome: { kind: 'CREATED', replayed: false, run: { accountId: 1, previousPaperRunId: 2, paperRunId: 3 } } });
    expect(newKey).toHaveBeenCalledTimes(1);
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0].body).toEqual({ currentPaperRunId: 2 }); // the run the user SAW, frozen at confirmation
    expect(runIds(await { mock })).toEqual([1, 2, 3]);
  });

  it('CLOSE after OPEN sends nothing and leaves nothing behind', async () => {
    const { controller, mock } = world();
    controller.open(account(), onScreen());
    expect(controller.close()).toEqual({ done: true });
    expect(controller.getState().status).toBe(S.IDLE);
    expect(await controller.confirm()).toEqual({ started: false, reason: 'NOT_CONFIRMING' });
    expect(mock.calls).toHaveLength(0);
  });

  it('after CREATED a second request is refused (ALREADY_CREATED) until the result is dismissed; dismissing changes nothing on the server', async () => {
    const w = world();
    await confirmed(w);
    expect(w.controller.open(account(), onScreen())).toMatchObject({ opened: false, reason: 'ALREADY_CREATED' });
    expect(w.controller.dismiss()).toEqual({ done: true });
    expect(w.controller.getState().status).toBe(S.IDLE);
    expect(runIds(w)).toEqual([1, 2, 3]);
  });

  it('the controller does NOT change the workspace: it holds attempts only (no store is imported, nothing selected)', async () => {
    const w = world();
    await confirmed(w);
    expect(Object.keys(w.controller).sort()).toEqual(['close', 'confirm', 'dismiss', 'getState', 'listenerFailures', 'lostOnSessionChange', 'open', 'recover', 'retry', 'subscribe', 'syncPlan']);
  });
});

describe('open(): the new run is only OFFERED for an eligible run of this context', () => {
  it.each([
    [account(), onScreen({ status: 'ARCHIVED' }), 'RUN_ARCHIVED'],
    [account(), onScreen({ status: undefined }), 'RUN_STATUS_UNKNOWN'],
    [account(), onScreen({ paperRunId: 9 }), 'OTHER_CONTEXT'],
    [account({ accountId: 9 }), onScreen(), 'OTHER_CONTEXT'],
    [account({ status: 'SUSPENDED' }), onScreen(), 'ACCOUNT_NOT_ACTIVE'],
    [null, onScreen(), 'NO_RUN'],
    [account(), null, 'NO_RUN'],
  ])('%#: not opened (%s), no state change, nothing sent', (acc, run, reason) => {
    const { controller, mock } = world();
    expect(controller.open(acc, run)).toMatchObject({ opened: false, reason });
    expect(controller.getState().status).toBe(S.IDLE);
    expect(mock.calls).toHaveLength(0);
  });

  it('stale data is never offered; opening twice does not make a second draft', () => {
    const { controller } = world();
    expect(controller.open(account(), onScreen(), { stale: true })).toMatchObject({ opened: false, reason: 'STALE' });
    expect(controller.open(account(), onScreen()).opened).toBe(true);
    expect(controller.open(account(), onScreen())).toMatchObject({ opened: false, reason: 'ALREADY_CONFIRMING' });
  });

  it('the draft holds only the run the user sees: no cash, no position, no count (nothing is made up before the server answers)', () => {
    const { controller } = world();
    controller.open(account(), onScreen());
    const { draft } = controller.getState();
    expect(Object.keys(draft.run).sort()).toEqual(['paperRunId', 'startedAt']);
    expect(JSON.stringify(draft)).not.toMatch(/cash|position|performance|equity|Rp/i);
  });
});

describe('duplicate clicks and the key of an intent', () => {
  it('two confirms in the same tick send ONE request with ONE key', async () => {
    const w = world({ directive: slowFirst() });
    w.controller.open(account(), onScreen());
    const [a, b] = await Promise.all([w.controller.confirm(), w.controller.confirm()]);
    expect(a).toEqual({ started: true });
    expect(b).toEqual({ started: false, reason: 'IN_FLIGHT' });
    expect(w.mock.calls).toHaveLength(1);
    expect(w.newKey).toHaveBeenCalledTimes(1);
    expect(runIds(w)).toEqual([1, 2, 3]);
  });

  it('confirm, retry, recover, open and confirm again in one tick send exactly one request', async () => {
    const w = world({ directive: slowFirst() });
    w.controller.open(account(), onScreen());
    const all = await Promise.all([w.controller.confirm(), w.controller.retry(), w.controller.recover(), Promise.resolve(w.controller.open(account(), onScreen())), w.controller.confirm()]);
    expect(all[0]).toEqual({ started: true });
    expect(all.slice(1).map((one) => one.started ?? one.opened)).toEqual([false, false, false, false]);
    expect(w.mock.calls).toHaveLength(1);
  });

  it('a secure-key failure sends nothing and stays CONFIRMING', async () => {
    const w = world({ newKey: vi.fn(() => { throw new TypeError('SECURE_KEY_UNAVAILABLE'); }) });
    w.controller.open(account(), onScreen());
    expect(await w.controller.confirm()).toEqual({ started: false, reason: 'SECURE_KEY_UNAVAILABLE' });
    expect(w.controller.getState().status).toBe(S.CONFIRMING);
    expect(w.mock.calls).toHaveLength(0);
  });

  it('the key is a fresh secure key per confirmed intent and is never an order or cancellation key (a UUID made for this intent only)', async () => {
    const w = world();
    await confirmed(w);
    expect(w.mock.calls[0].key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('refusals, and no automatic retry', () => {
  it('RUN_RESET_BLOCKED: REJECTED BLOCKED, no run is created, no count or name is kept, one request, and retry() is refused (the refusal is stored: the same key can only bring the same answer)', async () => {
    const w = world({ blockers: { OPEN_ORDERS: 2, UNSETTLED_FILLS: 1 } });
    await confirmed(w);
    const state = w.controller.getState();
    expect(state).toMatchObject({ status: S.REJECTED, outcome: { kind: 'REJECTED', category: 'BLOCKED', code: 'RUN_RESET_BLOCKED' } });
    expect(JSON.stringify(state.outcome)).not.toMatch(/OPEN_ORDERS|UNSETTLED|count|"2"|\b2\b.*orders/);
    expect(await w.controller.retry()).toMatchObject({ started: false, reason: 'RETRY_NOT_ALLOWED_HERE' });
    await sleep(30);
    expect(w.mock.calls).toHaveLength(1);
    expect(runIds(w)).toEqual([1, 2]);
  });

  it('after the blockers are gone the user opens and confirms AGAIN: a NEW key, a new request, and then the run is created (the stored refusal is not replayed)', async () => {
    const w = world({ blockers: { OPEN_ORDERS: 1 } });
    await confirmed(w);
    const firstKey = w.mock.calls[0].key;
    w.mock.setBlockers({});
    expect(w.controller.open(account(), onScreen())).toMatchObject({ opened: true });
    expect(await w.controller.confirm()).toEqual({ started: true });
    expect(w.mock.calls).toHaveLength(2);
    expect(w.mock.calls[1].key).not.toBe(firstKey);
    expect(w.newKey).toHaveBeenCalledTimes(2);
    expect(w.controller.getState()).toMatchObject({ status: S.CREATED, outcome: { run: { paperRunId: 3 } } });
  });

  it.each([
    ['open orders', { OPEN_ORDERS: 1 }], ['active reservations', { ACTIVE_RESERVATIONS: 1 }], ['unsettled fills', { UNSETTLED_FILLS: 1 }], ['pending transfers', { PENDING_TRANSFERS: 1 }],
  ])('%s: the same generic refusal, no run', async (_name, blockers) => {
    const w = world({ blockers });
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'BLOCKED' } });
    expect(runIds(w)).toEqual([1, 2]);
  });

  it('PAPER_RUN_CLOSED (another tab replaced the run): REJECTED RUN_CLOSED, no run is created, the SAME run can not be targeted again, and a NEW key against the replaced run never makes a second run', async () => {
    const w = world();
    w.mock.archiveBehindBack(1); // run 2 -> ARCHIVED, run 3 ACTIVE, behind the user's back
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'RUN_CLOSED', code: 'PAPER_RUN_CLOSED' } });
    expect(w.controller.open(account(), onScreen())).toMatchObject({ opened: false, reason: 'CLOSED_RUN_CAN_NOT_BE_REPLACED_AGAIN' });
    expect(runIds(w)).toEqual([1, 2, 3]); // only the run the other tab made
    expect(w.mock.calls).toHaveLength(1);
  });

  it('after PAPER_RUN_CLOSED the screen is refreshed to the active run (run 3): that is a new context and a new request is possible there', async () => {
    const w = world();
    w.mock.archiveBehindBack(1);
    await confirmed(w);
    place.runId = 3; // the context was refreshed by something else (not this controller)
    expect(w.controller.getState().status).toBe(S.IDLE);
    expect(w.controller.open(account(), onScreen({ paperRunId: 3 }))).toMatchObject({ opened: true });
  });

  it('a temporary refusal that made nothing (503) is retryable by the USER with the SAME key; nothing is retried by itself', async () => {
    const w = world({ directive: (call) => (call.index === 0 ? { refuse: { status: 503, code: 'DATABASE_BUSY' } } : undefined) });
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'UNAVAILABLE_NOW' } });
    await sleep(40);
    expect(w.mock.calls).toHaveLength(1);
    expect(await w.controller.retry()).toEqual({ started: true });
    expect(w.mock.calls[1].key).toBe(w.mock.calls[0].key);
    expect(w.controller.getState().status).toBe(S.CREATED);
    expect(w.newKey).toHaveBeenCalledTimes(1);
    expect(runIds(w)).toEqual([1, 2, 3]);
  });

  it('an account of another user is 404: REJECTED NOT_FOUND, not retryable', async () => {
    const w = world({ owner: 'someone-else' });
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'NOT_FOUND' } });
    expect(await w.controller.retry()).toMatchObject({ started: false });
  });

  it('a 401 is AUTH_REQUIRED: not "created" and not "failed"; no run exists', async () => {
    const w = world({ expiredTokens: new Set(['token-one']) });
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.AUTH_REQUIRED, outcome: { kind: 'AUTH_REQUIRED' } });
    expect(runIds(w)).toEqual([1, 2]);
  });
});

describe('timeout and uncertain outcomes', () => {
  it('a timeout after the server created the run is OUTCOME_UNCERTAIN: never CREATED, never REJECTED, no replacement key, and the UI still showing the old run proves nothing', async () => {
    const w = world({ timeoutMs: 40, directive: slowFirst(250) });
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { kind: 'OUTCOME_UNCERTAIN', reason: 'TIMEOUT' } });
    await sleep(300); // the server finished meanwhile
    expect(runIds(w)).toEqual([1, 2, 3]);
    expect(w.controller.getState().status).toBe(S.OUTCOME_UNCERTAIN); // nothing in the app moved by itself
    expect(w.newKey).toHaveBeenCalledTimes(1);
    expect(w.mock.calls).toHaveLength(1);
  });

  it('a lost response (the run was started) is uncertain; open / confirm / retry / dismiss are refused (the key is not thrown away)', async () => {
    const w = world({ directive: () => ({ createThenNetworkError: true }) });
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'NETWORK' } });
    expect(w.controller.open(account(), onScreen())).toMatchObject({ opened: false, reason: 'UNRESOLVED' });
    expect(await w.controller.confirm()).toMatchObject({ started: false });
    expect(await w.controller.retry()).toMatchObject({ started: false });
    expect(w.controller.dismiss()).toMatchObject({ done: false, reason: 'DISMISS_NOT_ALLOWED_HERE' });
    await sleep(40);
    expect(w.mock.calls).toHaveLength(1);
    expect(w.newKey).toHaveBeenCalledTimes(1);
  });

  it('an unreadable 201, a 201 that is not about this account / this run, a 201 whose new run is the old run, a 201 without an id, and a success that is not 201 are all uncertain (never success)', async () => {
    for (const plan of [{ unreadable: true }, { otherAccount: true }, { otherPrevious: true }, { sameRun: true }, { noIdentity: true }, { status: 200 }]) {
      resetAuthStoreForTests();
      signIn();
      const w = world({ directive: () => plan });
      await confirmed(w);
      expect(w.controller.getState(), JSON.stringify(plan)).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'UNREADABLE_RESPONSE' } });
    }
  });
});

describe('recovery: explicit, user-asked, reads only', () => {
  const lost = () => world({ directive: () => ({ createThenNetworkError: true }) });

  it('a COMPLETED receipt and the account agreeing -> CREATED (recovered, source RECEIPT_AND_ACCOUNT); only GETs; the same key; no POST', async () => {
    const w = lost();
    await confirmed(w);
    const key = w.mock.calls[0].key;
    expect(await w.controller.recover()).toEqual({ started: true });
    expect(w.controller.getState()).toMatchObject({ status: S.CREATED, outcome: { kind: 'CREATED', recovered: true, source: 'RECEIPT_AND_ACCOUNT', lookup: 'CONFIRMED', run: { paperRunId: 3 } } });
    expect(w.mock.calls).toHaveLength(1);
    expect(w.mock.reads.map((read) => read.kind)).toEqual(['receipt', 'account']);
    expect(w.mock.reads[0]).toMatchObject({ key, operation: 'RESET_RUN' });
    expect(w.newKey).toHaveBeenCalledTimes(1);
  });

  it('a COMPLETED receipt whose account read fails is still CREATED, from the receipt (lookup UNAVAILABLE)', async () => {
    const w = world({ directive: () => ({ createThenNetworkError: true }), readDirective: ({ kind }) => (kind === 'account' ? { networkError: true } : undefined) });
    await confirmed(w);
    await w.controller.recover();
    expect(w.controller.getState()).toMatchObject({ status: S.CREATED, outcome: { source: 'RECEIPT', lookup: 'UNAVAILABLE' } });
  });

  it('a stored refusal whose answer was lost -> REJECTED, recovered, source RECEIPT (no count)', async () => {
    const w = world({ blockers: { PENDING_TRANSFERS: 1 }, timeoutMs: 40, directive: slowFirst(200) });
    await confirmed(w);
    expect(w.controller.getState().status).toBe(S.OUTCOME_UNCERTAIN);
    await sleep(220);
    await w.controller.recover();
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'BLOCKED', recovered: true, source: 'RECEIPT' } });
    expect(JSON.stringify(w.controller.getState().outcome)).not.toMatch(/PENDING_TRANSFERS|count/);
    expect(runIds(w)).toEqual([1, 2]);
  });

  it('no receipt yet (404) is still uncertain, and another run being ACTIVE now is only an OBSERVATION: it is not "created" (another tab may have done it)', async () => {
    const w = world({ readDirective: ({ kind }) => (kind === 'receipt' ? { hide: true } : undefined), directive: () => ({ networkError: true }) });
    w.mock.archiveBehindBack(1); // another tab replaced the run; this attempt never reached the server
    await confirmed(w);
    await w.controller.recover();
    const state = w.controller.getState();
    expect(state).toMatchObject({ status: S.OUTCOME_UNCERTAIN, recoveries: 1, outcome: { reason: 'RECEIPT_NOT_FOUND', recoveryAttempts: 1, observation: { activeRunId: 3, replacedRunStatus: 'ARCHIVED' } } });
    expect(state.status).not.toBe(S.CREATED);
  });

  it('no receipt and the old run still ACTIVE is NOT a failure either', async () => {
    const w = world({ directive: () => ({ networkError: true }), readDirective: ({ kind }) => (kind === 'receipt' ? { hide: true } : undefined) });
    await confirmed(w);
    await w.controller.recover();
    expect(w.controller.getState()).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'RECEIPT_NOT_FOUND', observation: { activeRunId: 2, replacedRunStatus: 'ACTIVE' } } });
  });

  it('a malformed receipt, a wrong operation, a wrong key, a wrong resource, another account or another previous run all stay uncertain', async () => {
    for (const receipt of ['wrongOperation', 'wrongKey', 'badBody', 'badResource', 'otherAccount', 'otherPrevious', 'unknownOutcome']) {
      resetAuthStoreForTests();
      signIn();
      const w = world({ directive: () => ({ createThenNetworkError: true }), readDirective: ({ kind }) => (kind === 'receipt' ? { receipt } : undefined) });
      await confirmed(w);
      await w.controller.recover();
      expect(w.controller.getState(), receipt).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'RECEIPT_UNREADABLE' } });
    }
  });

  it('a receipt whose account is missing, is another account, is unreadable, or contradicts it, stays uncertain', async () => {
    for (const [account_, reason] of [['missing', 'RECEIPT_ACCOUNT_MISSING'], ['other', 'RECEIPT_ACCOUNT_MISMATCH'], ['unreadable', 'RECEIPT_ACCOUNT_MISMATCH'], ['noNewRun', 'RECEIPT_ACCOUNT_CONTRADICTS'], ['previousStillActive', 'RECEIPT_ACCOUNT_CONTRADICTS']]) {
      resetAuthStoreForTests();
      signIn();
      const w = world({ directive: () => ({ createThenNetworkError: true }), readDirective: ({ kind }) => (kind === 'account' ? { account: account_ } : undefined) });
      await confirmed(w);
      await w.controller.recover();
      expect(w.controller.getState(), account_).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason } });
    }
  });

  it('an authentication failure while recovering stays OUTCOME_UNCERTAIN (RECOVERY_AUTH_REQUIRED), never AUTH_REQUIRED', async () => {
    const w = lost();
    await confirmed(w);
    server.use(...createNewRunMock({ expiredTokens: new Set(['token-one']) }).handlers);
    await w.controller.recover();
    expect(w.controller.getState()).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'RECOVERY_AUTH_REQUIRED' } });
    expect(w.controller.getState().status).not.toBe(S.AUTH_REQUIRED);
  });

  it('a timeout of the check, and a check that is repeated, stay uncertain and count the checks; only one check runs at a time; no key is made', async () => {
    const w = world({ timeoutMs: 60, directive: () => ({ createThenNetworkError: true }), readDirective: ({ kind, index }) => (kind === 'receipt' && index === 0 ? { delayMs: 300 } : undefined) });
    await confirmed(w);
    const first = w.controller.recover();
    expect(await w.controller.recover()).toEqual({ started: false, reason: 'IN_FLIGHT' });
    await first;
    expect(w.controller.getState()).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'TIMEOUT', recoveryAttempts: 1 } });
    await w.controller.recover();
    expect(w.controller.getState()).toMatchObject({ status: S.CREATED, recoveries: 2 });
    expect(w.newKey).toHaveBeenCalledTimes(1);
    await sleep(320);
  });

  it('recover() outside OUTCOME_UNCERTAIN, or without a service, does nothing and never makes a key', async () => {
    const w = world();
    expect(await w.controller.recover()).toMatchObject({ started: false, reason: 'NO_ATTEMPT' });
    await confirmed(w);
    expect(await w.controller.recover()).toMatchObject({ started: false });
    const bare = createNewRunController({ api: { createRun: vi.fn() }, readContext, newKey: vi.fn() });
    expect(await bare.recover()).toEqual({ started: false, reason: 'RECOVERY_NOT_CONFIGURED' });
    expect(w.newKey).toHaveBeenCalledTimes(1);
  });
});

describe('same-key replay and a changed body on the same key (server side, through the mock)', () => {
  const service = () => createRunCreationApi(createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1' }), getAuth: readAuthSnapshot }));
  const asked = { accountId: 1, currentPaperRunId: 2 };

  it('an explicit retry with the same key creates ONE run; a later replay of that key is the stored answer (Idempotency-Replayed), not a second run', async () => {
    const w = world({ directive: (call) => (call.index === 0 ? { refuse: { status: 503, code: 'DATABASE_BUSY' } } : undefined) });
    await confirmed(w);
    await w.controller.retry();
    expect(runIds(w)).toEqual([1, 2, 3]);
    const replay = await service().createRun({ request: asked, idempotencyKey: w.mock.calls[0].key });
    expect(replay.replayed).toBe(true);
    expect(runIds(w)).toEqual([1, 2, 3]);
  });

  it('the same key with ANOTHER run to replace is refused by the server (IDEMPOTENCY_KEY_REUSED): a changed intent needs a new key', async () => {
    const w = world();
    await confirmed(w);
    const error = await service().createRun({ request: { ...asked, currentPaperRunId: 3 }, idempotencyKey: w.mock.calls[0].key }).catch((e) => e);
    expect(error).toMatchObject({ status: 409, code: 'IDEMPOTENCY_KEY_REUSED' });
    expect(runIds(w)).toEqual([1, 2, 3]);
  });
});

describe('isolation: account, run, session', () => {
  it('account A -> B: the attempt of A is not shown on B, and an answer for A never appears on B; B -> A finds A\'s attempt again', async () => {
    const w = world({ directive: slowFirst(120) });
    w.controller.open(account(), onScreen());
    const pending = w.controller.confirm();
    place.accountId = 5; // the screen moves to account B while A's request is in flight
    expect(w.controller.getState().status).toBe(S.IDLE);
    await pending;
    expect(w.controller.getState().status).toBe(S.IDLE); // A's answer is not on B
    place.accountId = 1;
    expect(w.controller.getState()).toMatchObject({ status: S.CREATED, outcome: { run: { accountId: 1 } } });
    expect(w.controller.lostOnSessionChange()).toBe(0);
  });

  it('run 2 -> 3 and back behaves the same (the key holds the run to replace, not the workspace generation)', async () => {
    const w = world();
    await confirmed(w);
    place.runId = 3;
    expect(w.controller.getState().status).toBe(S.IDLE);
    place.runId = 2;
    expect(w.controller.getState().status).toBe(S.CREATED);
  });

  it('the draft of A is not confirmable on B: confirm() on another context starts nothing', async () => {
    const w = world();
    w.controller.open(account(), onScreen());
    place.accountId = 5;
    expect(await w.controller.confirm()).toMatchObject({ started: false });
    expect(w.mock.calls).toHaveLength(0);
  });

  it('concurrent independent attempts: two accounts each start their own run, with their own keys and states', async () => {
    const w = world({ accounts: [{ accountId: 1, status: 'ACTIVE', runs: [makeRun({ paperRunId: 2 })] }, { accountId: 7, status: 'ACTIVE', runs: [makeRun({ paperRunId: 5 })] }] });
    await confirmed(w);
    place = { accountId: 7, runId: 5 };
    w.controller.open(account({ accountId: 7 }), onScreen({ paperRunId: 5 }));
    await w.controller.confirm();
    expect(w.mock.calls.map((call) => [call.accountId, call.body.currentPaperRunId])).toEqual([[1, 2], [7, 5]]);
    expect(new Set(w.mock.calls.map((call) => call.key)).size).toBe(2);
    expect(w.controller.getState().outcome.run).toMatchObject({ accountId: 7, previousPaperRunId: 5 });
    place = { accountId: 1, runId: 2 };
    expect(w.controller.getState().outcome.run).toMatchObject({ accountId: 1, previousPaperRunId: 2 });
  });

  it('logout while creating: the attempt is dropped, the unresolved one is COUNTED (not hidden), and the late answer is not shown in the next session', async () => {
    const w = world({ directive: slowFirst(120) });
    w.controller.open(account(), onScreen());
    const pending = w.controller.confirm();
    resetAuthStoreForTests(); // sign-out: the generation changes
    expect(w.controller.getState().status).toBe(S.IDLE);
    await pending;
    signIn('token-two');
    expect(w.controller.getState().status).toBe(S.IDLE);
    expect(w.controller.lostOnSessionChange()).toBeGreaterThanOrEqual(1);
  });

  it('login again after an uncertain attempt: the attempt is gone, recover() fails closed (NO_ATTEMPT), and no replacement key is made', async () => {
    const w = world({ directive: () => ({ createThenNetworkError: true }) });
    await confirmed(w);
    expect(w.controller.getState().status).toBe(S.OUTCOME_UNCERTAIN);
    signIn('token-two'); // a new session
    expect(w.controller.getState().status).toBe(S.IDLE);
    expect(w.controller.lostOnSessionChange()).toBe(1);
    expect(await w.controller.recover()).toMatchObject({ started: false, reason: 'NO_ATTEMPT' });
    expect(w.newKey).toHaveBeenCalledTimes(1);
    expect(runIds(w)).toEqual([1, 2, 3]); // the run WAS started: the client lost its handle, it is stated and counted, not hidden
  });

  it('session expiry: a draft (no key yet) dropped by a session change is not counted as lost', () => {
    const w = world();
    w.controller.open(account(), onScreen());
    signIn('token-two');
    expect(w.controller.getState().status).toBe(S.IDLE);
    expect(w.controller.lostOnSessionChange()).toBe(0);
  });

  it('a late ERROR after the context moved is dropped, too', async () => {
    const w = world({ directive: () => ({ delayMs: 100, refuse: { status: 409, code: 'PAPER_RUN_CLOSED' } }) });
    w.controller.open(account(), onScreen());
    const pending = w.controller.confirm();
    place.runId = 9;
    await pending;
    expect(w.controller.getState().status).toBe(S.IDLE);
    place.runId = 2;
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED });
  });

  it('unmounting (unsubscribing) does not abort or mark anything: the attempt carries on and the next screen finds its result; clearing the UI does not undo the run', async () => {
    const w = world({ directive: slowFirst(120) });
    const listener = vi.fn();
    const stop = w.controller.subscribe(listener);
    w.controller.open(account(), onScreen());
    const pending = w.controller.confirm();
    stop(); // the screen is gone
    const calls = listener.mock.calls.length;
    await pending;
    expect(listener.mock.calls.length).toBe(calls);
    expect(w.controller.getState().status).toBe(S.CREATED);
    expect(runIds(w)).toEqual([1, 2, 3]);
  });
});

describe('syncPlan: what the workspace may do after a CONFIRMED run (it changes nothing)', () => {
  it('after CREATED the account\'s runs are read AGAIN (GET only) and the plan says the workspace may move to the new run', async () => {
    const w = world();
    await confirmed(w);
    const reads = w.mock.reads.length;
    const plan = await w.controller.syncPlan();
    expect(plan).toMatchObject({ apply: true, reason: 'VERIFIED', accountId: 1, selectRunId: 3 });
    expect(plan.runs.map((run) => [run.paperRunId, run.status])).toEqual([[1, 'ARCHIVED'], [2, 'ARCHIVED'], [3, 'ACTIVE']]);
    expect(w.mock.reads.length).toBe(reads + 1);
    expect(w.mock.calls).toHaveLength(1); // no POST
    expect(w.controller.getState().status).toBe(S.CREATED); // the controller held nothing back and changed nothing
  });

  it('no plan before a confirmation: IDLE, CONFIRMING, CREATING, uncertain, rejected all say NOT_CREATED, and nothing is read', async () => {
    const w = world({ blockers: { OPEN_ORDERS: 1 } });
    expect(await w.controller.syncPlan()).toEqual({ apply: false, reason: 'NOT_CREATED' });
    w.controller.open(account(), onScreen());
    expect(await w.controller.syncPlan()).toEqual({ apply: false, reason: 'NOT_CREATED' });
    await w.controller.confirm();
    expect(await w.controller.syncPlan()).toEqual({ apply: false, reason: 'NOT_CREATED' });
    expect(w.mock.reads).toHaveLength(0);
  });

  it('if the runs read do not show the new run (the POST alone is not enough), there is no plan', async () => {
    const w = world({ readDirective: ({ kind }) => (kind === 'account' ? { account: 'noNewRun' } : undefined) });
    await confirmed(w);
    expect(await w.controller.syncPlan()).toEqual({ apply: false, reason: 'RUNS_NOT_VERIFIED' });
  });

  it('if the read fails, there is no plan; a stale success after a logout or an account switch is never planned', async () => {
    const failing = world({ readDirective: ({ kind }) => (kind === 'account' ? { networkError: true } : undefined) });
    await confirmed(failing);
    expect(await failing.controller.syncPlan()).toEqual({ apply: false, reason: 'RUNS_NOT_VERIFIED' });
    resetAuthStoreForTests();
    signIn();
    const w = world({ readDirective: ({ kind }) => (kind === 'account' ? { delayMs: 80 } : undefined) });
    await confirmed(w);
    const pending = w.controller.syncPlan();
    place.accountId = 5; // the screen moves while the read is on the wire
    expect(await pending).toMatchObject({ apply: false, reason: 'ACCOUNT_CHANGED' });
  });

  it('without a recovery service it does nothing', async () => {
    const bare = createNewRunController({ api: { createRun: vi.fn() }, readContext });
    expect(await bare.syncPlan()).toEqual({ apply: false, reason: 'RECOVERY_NOT_CONFIGURED' });
  });
});

describe('construction', () => {
  it('needs an api with createRun and a readContext', () => {
    expect(() => createNewRunController({ readContext })).toThrow(TypeError);
    expect(() => createNewRunController({ api: {}, readContext })).toThrow(TypeError);
    expect(() => createNewRunController({ api: { createRun: () => {} } })).toThrow(TypeError);
  });
});
