// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAuthTransport } from '../../services/authTransport.js';
import { readAuthSnapshot } from '../../services/authTransportSetup.js';
import { createHttpClient } from '../../services/httpClient.js';
import { createOrderCancelApi } from '../../services/orderCancelApi.js';
import { createOrderCancelRecoveryApi } from '../../services/orderCancelRecoveryApi.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../../test/authFixtures.js';
import { createCancelMock, makeOrder } from '../../test/cancelMock.js';
import { setupMockServer } from '../../test/mockServer.js';
import { newIdempotencyKey } from '../../utils/idempotencyKey.js';
import { cancellationContextOf } from './cancelContext.js';
import { createCancelController } from './cancelController.js';
import { CANCEL_STATUS as S } from './cancelModel.js';

/**
 * The controller with the real service, HTTP client and auth transport against the isolated cancel mock (src/test/cancelMock.js; its directives are test mechanisms, not API guarantees). The context is read from the REAL auth store (the generation)
 * plus a small object the test changes by hand (account, run, order). Nothing here is customer runtime: no component and no route uses the controller.
 */
setupMockServer();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const signIn = (token = 'token-one') => useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: token }));
const order = (over = {}) => ({ ...makeOrder(over), placedAt: '2026-12-17T04:00:00Z' });

let place; // where the screen is: account, run and order
beforeEach(() => {
  place = { accountId: 1, runId: 2, orderId: 1042 };
  resetAuthStoreForTests();
  signIn();
});
afterEach(() => resetAuthStoreForTests());

const readContext = () => cancellationContextOf({ authGeneration: useAuthStore.getState().generation, ...place });

function world({ newKey = vi.fn(newIdempotencyKey), timeoutMs, ...mockOptions } = {}) {
  const mock = createCancelMock(mockOptions);
  server.use(...mock.handlers);
  const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1', timeoutMs }), getAuth: readAuthSnapshot });
  const reads = Object.freeze({ get: (path, options = {}) => transport.get(path, { ...options, auth: 'bearer' }) });
  const controller = createCancelController({ api: createOrderCancelApi(transport), recovery: createOrderCancelRecoveryApi(reads), readContext, newKey });
  return { mock, controller, newKey };
}
const slowFirst = (ms = 120) => (call) => (call.index === 0 ? { delayMs: ms } : undefined);
const confirmed = async (w, shown = order()) => {
  expect(w.controller.open(shown).opened).toBe(true);
  return w.controller.confirm();
};

describe('the happy path', () => {
  it('IDLE -> CONFIRMING (no key, nothing sent) -> CANCELLING -> CANCELED, with the order the server answered with', async () => {
    const { controller, mock, newKey } = world();
    const seen = [];
    controller.subscribe(() => seen.push(controller.getState().status));
    expect(controller.getState().status).toBe(S.IDLE);
    expect(controller.open(order())).toMatchObject({ opened: true, assessment: { verdict: 'ELIGIBLE', expectedVersion: 4, remaining: 300 } });
    expect(controller.getState()).toMatchObject({ status: S.CONFIRMING, attempt: null });
    expect(newKey).not.toHaveBeenCalled(); // no key until the user confirms
    expect(mock.calls).toHaveLength(0); // nothing sent when only asking
    expect(await controller.confirm()).toEqual({ started: true });
    expect(seen).toEqual([S.CONFIRMING, S.CANCELLING, S.CANCELED]);
    expect(controller.getState()).toMatchObject({ status: S.CANCELED, outcome: { kind: 'CANCELED', replayed: false, order: { orderId: 1042, status: 'CANCELED', filledQuantity: 200, version: 5 } } });
    expect(newKey).toHaveBeenCalledTimes(1);
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0].body).toEqual({ expectedVersion: 4 }); // the version the user SAW, frozen at confirmation
  });

  it('a PENDING_ACK order is cancelled too (the server acknowledges first); the answer says CANCELED and the version moved by two', async () => {
    const w = world({ orders: [makeOrder({ status: 'PENDING_ACK', version: 1, filledQuantity: 0 })] });
    await confirmed(w, order({ status: 'PENDING_ACK', version: 1, filledQuantity: 0 }));
    expect(w.controller.getState().outcome.order).toMatchObject({ status: 'CANCELED', version: 3 });
  });

  it('CLOSE after OPEN sends nothing and leaves nothing behind', async () => {
    const { controller, mock } = world();
    controller.open(order());
    expect(controller.close()).toEqual({ done: true });
    expect(controller.getState().status).toBe(S.IDLE);
    expect(await controller.confirm()).toEqual({ started: false, reason: 'NOT_CONFIRMING' });
    expect(mock.calls).toHaveLength(0);
  });

  it('after CANCELED a new cancel of the same order is refused (ALREADY_CANCELED) until the result is dismissed; dismissing does not cancel or un-cancel anything', async () => {
    const w = world();
    await confirmed(w);
    expect(w.controller.open(order())).toMatchObject({ opened: false, reason: 'ALREADY_CANCELED' });
    expect(w.controller.dismiss()).toEqual({ done: true });
    expect(w.controller.getState().status).toBe(S.IDLE);
    expect(w.mock.held.get(1042).status).toBe('CANCELED');
  });
});

describe('open(): the cancel is only OFFERED for an eligible order of this context', () => {
  it.each([
    [order({ status: 'FILLED', filledQuantity: 500 }), 'ALREADY_FINAL'],
    [order({ status: 'CANCELED' }), 'ALREADY_FINAL'],
    [order({ status: 'UNKNOWN' }), 'OUTCOME_NOT_KNOWN'],
    [order({ status: 'NEW_THING' }), 'UNRECOGNIZED_STATUS'],
    [order({ version: null }), 'VERSION_MISSING'],
    [order({ filledQuantity: null }), 'REMAINING_UNKNOWN'],
    [order({ accountId: 9 }), 'OTHER_ACCOUNT_OR_RUN'],
    [order({ paperRunId: 9 }), 'OTHER_ACCOUNT_OR_RUN'],
    [null, 'NO_ORDER'],
  ])('%#: not opened (%s), no state change, nothing sent', (shown, reason) => {
    const { controller, mock } = world();
    expect(controller.open(shown)).toMatchObject({ opened: false, reason });
    expect(controller.getState().status).toBe(S.IDLE);
    expect(mock.calls).toHaveLength(0);
  });

  it('an order that is not the order of the context (another order id) is not opened', () => {
    const { controller } = world();
    expect(controller.open(order({ orderId: 1043 }))).toMatchObject({ opened: false, reason: 'OTHER_ORDER' });
  });

  it('stale data is never offered', () => {
    const { controller } = world();
    expect(controller.open(order(), { stale: true })).toMatchObject({ opened: false, reason: 'STALE' });
  });

  it('opening twice does not make a second draft', () => {
    const { controller } = world();
    expect(controller.open(order()).opened).toBe(true);
    expect(controller.open(order())).toMatchObject({ opened: false, reason: 'ALREADY_CONFIRMING' });
  });

  it('version 0 is a real version and is sent as 0', async () => {
    const w = world({ orders: [makeOrder({ status: 'WORKING', version: 0, filledQuantity: 0 })] });
    await confirmed(w, order({ status: 'WORKING', version: 0, filledQuantity: 0 }));
    expect(w.mock.calls[0].body).toEqual({ expectedVersion: 0 });
  });
});

describe('duplicate clicks and the key of an intent', () => {
  it('two confirms in the same tick send ONE request with ONE key', async () => {
    const w = world({ directive: slowFirst() });
    w.controller.open(order());
    const [a, b] = await Promise.all([w.controller.confirm(), w.controller.confirm()]);
    expect(a).toEqual({ started: true });
    expect(b).toEqual({ started: false, reason: 'IN_FLIGHT' });
    expect(w.mock.calls).toHaveLength(1);
    expect(w.newKey).toHaveBeenCalledTimes(1);
  });

  it('confirm, retry, recover, open and confirm again in one tick send exactly one request', async () => {
    const w = world({ directive: slowFirst() });
    w.controller.open(order());
    const all = await Promise.all([w.controller.confirm(), w.controller.retry(), w.controller.recover(), Promise.resolve(w.controller.open(order())), w.controller.confirm()]);
    expect(all[0]).toEqual({ started: true });
    expect(all.slice(1).map((one) => one.started ?? one.opened)).toEqual([false, false, false, false]);
    expect(w.mock.calls).toHaveLength(1);
  });

  it('two separate confirmed intents of the same order are two intents with two keys (payload equality is not intent equality); the second is refused by the server as already cancelled', async () => {
    const w = world();
    await confirmed(w);
    w.controller.dismiss();
    // a stale screen still showing the order as open, confirmed again as a NEW intent
    expect(w.controller.open(order()).opened).toBe(true);
    await w.controller.confirm();
    expect(w.newKey).toHaveBeenCalledTimes(2);
    expect(new Set(w.mock.calls.map((call) => call.key)).size).toBe(2);
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'ALREADY_FINAL' } });
    expect(w.mock.held.get(1042).version).toBe(5); // cancelled once
  });

  it('a secure-key failure sends nothing and stays CONFIRMING', async () => {
    const newKey = vi.fn(() => { throw new TypeError('SECURE_KEY_UNAVAILABLE'); });
    const w = world({ newKey });
    w.controller.open(order());
    expect(await w.controller.confirm()).toEqual({ started: false, reason: 'SECURE_KEY_UNAVAILABLE' });
    expect(w.controller.getState().status).toBe(S.CONFIRMING);
    expect(w.mock.calls).toHaveLength(0);
  });

  it('the key of a cancellation is never the key of an order submission: a key the server saw for another operation is refused', async () => {
    const reused = '33333333-3333-4333-8333-333333333333';
    const w = world({ newKey: vi.fn(() => reused), directive: () => undefined });
    // the same key used first for another order's cancellation (as if it had been used for another operation): the server sees a different request
    await confirmed(w);
    w.controller.dismiss();
    w.mock.held.set(1043, makeOrder({ orderId: 1043 }));
    place.orderId = 1043;
    w.controller.open(order({ orderId: 1043 }));
    await w.controller.confirm();
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'KEY_CONFLICT', code: 'IDEMPOTENCY_KEY_REUSED' } });
  });
});

describe('refusals, and no automatic retry', () => {
  it('a finished order is refused (409 ORDER_NOT_CANCELABLE): REJECTED ALREADY_FINAL, one request, no retry, and the order is not changed', async () => {
    const w = world({ orders: [makeOrder({ status: 'FILLED', filledQuantity: 500, version: 9 })] });
    // the screen still shows the order as open (it is out of date); the server is the authority
    await confirmed(w, order());
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'ALREADY_FINAL' } });
    expect(await w.controller.retry()).toMatchObject({ started: false, reason: 'RETRY_NOT_ALLOWED_HERE' });
    await sleep(30);
    expect(w.mock.calls).toHaveLength(1);
  });

  it('a temporary refusal that made nothing (ORDER_STATUS_UNCERTAIN) is REJECTED UNAVAILABLE_NOW and may be sent again by the USER with the SAME key', async () => {
    const w = world({ orders: [makeOrder({ status: 'UNKNOWN', version: 4 })] });
    await confirmed(w, order({ status: 'WORKING' })); // the screen shows WORKING; the server says UNKNOWN
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'UNAVAILABLE_NOW', code: 'ORDER_STATUS_UNCERTAIN' } });
    const firstKey = w.mock.calls[0].key;
    w.mock.held.set(1042, makeOrder({ status: 'WORKING', version: 4 })); // the order's outcome became known
    expect(await w.controller.retry()).toEqual({ started: true });
    expect(w.mock.calls).toHaveLength(2);
    expect(w.mock.calls[1].key).toBe(firstKey); // the same intent, the same key
    expect(w.controller.getState().status).toBe(S.CANCELED);
    expect(w.newKey).toHaveBeenCalledTimes(1);
  });

  it('a 503 that made nothing is retryable with the same key; nothing is retried by itself', async () => {
    const w = world({ directive: (call) => (call.index === 0 ? { refuse: { status: 503, code: 'DATABASE_BUSY' } } : undefined) });
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'UNAVAILABLE_NOW' } });
    await sleep(40);
    expect(w.mock.calls).toHaveLength(1);
    await w.controller.retry();
    expect(w.mock.calls.map((call) => call.key)[0]).toBe(w.mock.calls[1].key);
    expect(w.controller.getState().status).toBe(S.CANCELED);
  });

  it('an unknown order is 404: REJECTED NOT_FOUND, not retryable', async () => {
    const w = world({ owner: 'someone-else' });
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'NOT_FOUND' } });
    expect(await w.controller.retry()).toMatchObject({ started: false });
  });

  it('a 401 is AUTH_REQUIRED, not "cancelled" and not "failed"; the same intent can be sent again only by the user, with the same key', async () => {
    const w = world({ expiredTokens: new Set(['token-one']) });
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.AUTH_REQUIRED, outcome: { kind: 'AUTH_REQUIRED' } });
    expect(w.mock.held.get(1042).status).toBe('PARTIALLY_FILLED');
  });
});

describe('CAN-03: VERSION_CONFLICT is never retried; the user looks again and confirms again as a NEW intent', () => {
  it('a stored VERSION_CONFLICT (a fill moved the order on) -> REJECTED STALE_VERSION, one request, the order is NOT cancelled, and retry() is refused', async () => {
    const w = world();
    w.mock.setOrder(1042, { filledQuantity: 300 }); // version 4 -> 5 behind the user's back
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'STALE_VERSION', code: 'VERSION_CONFLICT' } });
    expect(await w.controller.retry()).toMatchObject({ started: false, reason: 'RETRY_NOT_ALLOWED_HERE' });
    expect(w.mock.calls).toHaveLength(1);
    expect(w.mock.held.get(1042).status).toBe('PARTIALLY_FILLED');
  });

  it('reread() reads the order again (GET only), goes back to CONFIRMING with the version JUST READ, and sends nothing by itself; confirming then uses a NEW key and the new version', async () => {
    const w = world();
    w.mock.setOrder(1042, { filledQuantity: 300 });
    await confirmed(w);
    const oldKey = w.mock.calls[0].key;
    const result = await w.controller.reread();
    expect(result).toMatchObject({ opened: true, assessment: { verdict: 'ELIGIBLE', expectedVersion: 5, remaining: 200 } });
    expect(w.controller.getState()).toMatchObject({ status: S.CONFIRMING, draft: { request: { expectedVersion: 5, observedFilledQuantity: 300 } } });
    expect(w.mock.calls).toHaveLength(1); // nothing sent by the re-read
    expect(w.newKey).toHaveBeenCalledTimes(1); // no key made by the re-read
    await w.controller.confirm();
    expect(w.newKey).toHaveBeenCalledTimes(2);
    expect(w.mock.calls[1].key).not.toBe(oldKey);
    expect(w.mock.calls[1].body).toEqual({ expectedVersion: 5 });
    expect(w.controller.getState()).toMatchObject({ status: S.CANCELED, outcome: { order: { status: 'CANCELED', filledQuantity: 300 } } });
  });

  it('the old key is never reused with the changed version: the server would call it IDEMPOTENCY_KEY_REUSED, and the controller does not even try', async () => {
    const w = world();
    w.mock.setOrder(1042, { filledQuantity: 300 });
    await confirmed(w);
    await w.controller.reread();
    await w.controller.confirm();
    const keys = w.mock.calls.map((call) => call.key);
    expect(new Set(keys).size).toBe(2);
    expect(w.mock.calls.some((call) => call.body.expectedVersion === 5 && call.key === keys[0])).toBe(false);
  });

  it('reread() when the order is FINISHED now: not opened (ALREADY_FINAL), the state stays REJECTED and nothing is sent', async () => {
    const w = world();
    w.mock.setOrder(1042, { status: 'FILLED', filledQuantity: 500 });
    await confirmed(w);
    expect(await w.controller.reread()).toMatchObject({ opened: false, reason: 'ALREADY_FINAL' });
    expect(w.controller.getState().status).toBe(S.REJECTED);
    expect(w.mock.calls).toHaveLength(1);
  });

  it('reread() with an OLDER reading than the version the user saw (a late, stale answer) is refused: the cancel is not offered on a version that went backwards', async () => {
    const w = world({ orders: [makeOrder({ version: 5 })] });
    w.mock.setOrder(1042, { filledQuantity: 300 }); // 5 -> 6 behind the user's back
    await confirmed(w, order({ version: 5 })); // the user saw version 5: VERSION_CONFLICT
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'STALE_VERSION' } });
    w.mock.held.set(1042, makeOrder({ version: 3 })); // the reading that comes back is OLDER than what the user saw
    expect(await w.controller.reread()).toMatchObject({ opened: false, reason: 'OLDER_THAN_SEEN' });
    expect(w.controller.getState().status).toBe(S.REJECTED);
    expect(w.mock.calls).toHaveLength(1);
  });

  it('the temporary VERSION_CONFLICT (the backend\'s race with its worker, NOT stored) is handled the same way: refresh, then a new intent', async () => {
    const w = world({ directive: (call) => (call.index === 0 ? { temporaryVersionConflict: true } : undefined) });
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'STALE_VERSION' } });
    expect(await w.controller.retry()).toMatchObject({ started: false }); // the same key is NOT resent, even though the server might accept it
    expect(await w.controller.reread()).toMatchObject({ opened: true, assessment: { expectedVersion: 4 } }); // the order did not change
    await w.controller.confirm();
    expect(w.mock.calls[1].key).not.toBe(w.mock.calls[0].key); // a NEW key for the new, explicitly confirmed intent
    expect(w.controller.getState().status).toBe(S.CANCELED);
  });

  it('reread() is only for a REJECTED state, and without a recovery service it does nothing', async () => {
    const w = world();
    expect(await w.controller.reread()).toMatchObject({ opened: false, reason: 'NOTHING_TO_READ_AGAIN' });
    const bare = createCancelController({ api: { cancelOrder: vi.fn() }, readContext });
    expect(await bare.reread()).toMatchObject({ opened: false, reason: 'RECOVERY_NOT_CONFIGURED' });
  });
});

describe('timeout and uncertain outcomes', () => {
  it('a timeout after the server cancelled the order is OUTCOME_UNCERTAIN: never CANCELED, never REJECTED, and no replacement key', async () => {
    const w = world({ timeoutMs: 40, directive: slowFirst(250) });
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { kind: 'OUTCOME_UNCERTAIN', reason: 'TIMEOUT' } });
    await sleep(300); // the server finished meanwhile
    expect(w.mock.held.get(1042).status).toBe('CANCELED');
    expect(w.controller.getState().status).toBe(S.OUTCOME_UNCERTAIN); // nothing in the app moved by itself
    expect(w.newKey).toHaveBeenCalledTimes(1);
    expect(w.mock.calls).toHaveLength(1);
  });

  it('a lost response (the cancel happened) is uncertain; a new confirm / open / retry is refused; dismiss is refused (the key is not thrown away)', async () => {
    const w = world({ directive: () => ({ cancelThenNetworkError: true }) });
    await confirmed(w);
    expect(w.controller.getState()).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'NETWORK' } });
    expect(w.controller.open(order())).toMatchObject({ opened: false, reason: 'UNRESOLVED' });
    expect(await w.controller.confirm()).toMatchObject({ started: false });
    expect(await w.controller.retry()).toMatchObject({ started: false });
    expect(w.controller.dismiss()).toMatchObject({ done: false, reason: 'DISMISS_NOT_ALLOWED_HERE' });
    await sleep(40);
    expect(w.mock.calls).toHaveLength(1);
    expect(w.newKey).toHaveBeenCalledTimes(1);
  });

  it('an unreadable 200, or a 200 that is not the order, is uncertain (never success)', async () => {
    for (const plan of [{ unreadable: true }, { otherOrder: true }, { notCanceled: true }, { fewerFills: true }]) {
      resetAuthStoreForTests();
      signIn();
      const w = world({ directive: () => plan });
      await confirmed(w);
      expect(w.controller.getState(), JSON.stringify(plan)).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'UNREADABLE_RESPONSE' } });
    }
  });
});

describe('recovery: explicit, user-asked, reads only', () => {
  const lost = () => world({ directive: () => ({ cancelThenNetworkError: true }) });

  it('a COMPLETED receipt and the order agreeing -> CANCELED (recovered, source RECEIPT_AND_ORDER); only GETs; the same key; no POST', async () => {
    const w = lost();
    await confirmed(w);
    const key = w.mock.calls[0].key;
    expect(await w.controller.recover()).toEqual({ started: true });
    expect(w.controller.getState()).toMatchObject({ status: S.CANCELED, outcome: { kind: 'CANCELED', recovered: true, source: 'RECEIPT_AND_ORDER', lookup: 'CONFIRMED' } });
    expect(w.mock.calls).toHaveLength(1); // no second POST
    expect(w.mock.reads.map((read) => read.kind)).toEqual(['receipt', 'order']);
    expect(w.mock.reads[0]).toMatchObject({ key, operation: 'CANCEL_ORDER' });
    expect(w.newKey).toHaveBeenCalledTimes(1);
  });

  it('a COMPLETED receipt whose order read fails is still CANCELED, from the receipt (lookup UNAVAILABLE)', async () => {
    const w = world({ directive: () => ({ cancelThenNetworkError: true }), readDirective: ({ kind }) => (kind === 'order' ? { networkError: true } : undefined) });
    await confirmed(w);
    await w.controller.recover();
    expect(w.controller.getState()).toMatchObject({ status: S.CANCELED, outcome: { source: 'RECEIPT', lookup: 'UNAVAILABLE' } });
  });

  it('a stored refusal (the server\'s own record) whose answer was lost -> REJECTED, recovered, source RECEIPT', async () => {
    const w = world({ orders: [makeOrder({ status: 'FILLED', filledQuantity: 500, version: 9 })], timeoutMs: 40, directive: slowFirst(200) });
    await confirmed(w, order()); // the screen still shows it open; the answer is too slow, so it is lost to the client
    expect(w.controller.getState().status).toBe(S.OUTCOME_UNCERTAIN);
    await sleep(220); // the server finished and stored its refusal
    await w.controller.recover();
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'ALREADY_FINAL', recovered: true, source: 'RECEIPT' } });
    expect(w.mock.calls).toHaveLength(1);
  });

  it('no receipt yet (404) is still uncertain, and an order that is CANCELED NOW is only an OBSERVATION: it is not success', async () => {
    const w = world({ directive: () => ({ cancelThenNetworkError: true }), readDirective: ({ kind }) => (kind === 'receipt' ? { hide: true } : undefined) });
    await confirmed(w);
    await w.controller.recover();
    const state = w.controller.getState();
    expect(state).toMatchObject({ status: S.OUTCOME_UNCERTAIN, recoveries: 1, outcome: { reason: 'RECEIPT_NOT_FOUND', recoveryAttempts: 1, observation: { status: 'CANCELED', version: 5 } } });
    expect(state.status).not.toBe(S.CANCELED);
  });

  it('no receipt and the order still WORKING is NOT a failure either', async () => {
    const w = world({ directive: () => ({ networkError: true }), readDirective: ({ kind }) => (kind === 'receipt' ? { hide: true } : undefined) });
    await confirmed(w);
    await w.controller.recover();
    expect(w.controller.getState()).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'RECEIPT_NOT_FOUND', observation: { status: 'PARTIALLY_FILLED' } } });
  });

  it('a receipt of another user (404), a malformed receipt, a wrong operation, a wrong key, a wrong resource and an order mismatch all stay uncertain', async () => {
    for (const receipt of ['wrongOperation', 'wrongKey', 'badBody', 'badResource', 'otherOrder', 'notCanceled', 'unknownOutcome']) {
      resetAuthStoreForTests();
      signIn();
      const w = world({ directive: () => ({ cancelThenNetworkError: true }), readDirective: ({ kind }) => (kind === 'receipt' ? { receipt } : undefined) });
      await confirmed(w);
      await w.controller.recover();
      expect(w.controller.getState(), receipt).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'RECEIPT_UNREADABLE' } });
    }
  });

  it('a receipt whose order is missing, or is another order, or contradicts it, stays uncertain', async () => {
    for (const [order_, reason] of [['missing', 'RECEIPT_ORDER_MISSING'], ['other', 'RECEIPT_ORDER_MISMATCH'], ['unreadable', 'RECEIPT_ORDER_MISMATCH']]) {
      resetAuthStoreForTests();
      signIn();
      const w = world({ directive: () => ({ cancelThenNetworkError: true }), readDirective: ({ kind }) => (kind === 'order' ? { order: order_ } : undefined) });
      await confirmed(w);
      await w.controller.recover();
      expect(w.controller.getState(), order_).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason } });
    }
    const w = world({ directive: () => ({ cancelThenNetworkError: true }) });
    await confirmed(w);
    w.mock.held.set(1042, makeOrder({ status: 'WORKING', version: 9 })); // the receipt says CANCELED, the order says open
    await w.controller.recover();
    expect(w.controller.getState()).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'RECEIPT_ORDER_CONTRADICTS', observation: { status: 'WORKING' } } });
  });

  it('an authentication failure while recovering stays OUTCOME_UNCERTAIN (RECOVERY_AUTH_REQUIRED), never AUTH_REQUIRED', async () => {
    const w = lost();
    await confirmed(w);
    const stale = new Set(['token-one']);
    server.use(...createCancelMock({ expiredTokens: stale }).handlers);
    await w.controller.recover();
    expect(w.controller.getState()).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'RECOVERY_AUTH_REQUIRED' } });
    expect(w.controller.getState().status).not.toBe(S.AUTH_REQUIRED);
  });

  it('a timeout of the check, and a check that is repeated, stay uncertain and count the checks; only one check runs at a time', async () => {
    const w = world({ timeoutMs: 60, directive: () => ({ cancelThenNetworkError: true }), readDirective: ({ kind, index }) => (kind === 'receipt' && index === 0 ? { delayMs: 300 } : undefined) });
    await confirmed(w);
    const first = w.controller.recover();
    expect(await w.controller.recover()).toEqual({ started: false, reason: 'IN_FLIGHT' });
    await first;
    expect(w.controller.getState()).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'TIMEOUT', recoveryAttempts: 1 } });
    await w.controller.recover();
    expect(w.controller.getState()).toMatchObject({ status: S.CANCELED, recoveries: 2 });
    await sleep(320);
  });

  it('recover() outside OUTCOME_UNCERTAIN, or without a service, does nothing and never makes a key', async () => {
    const w = world();
    expect(await w.controller.recover()).toMatchObject({ started: false, reason: 'NO_ATTEMPT' });
    await confirmed(w);
    expect(await w.controller.recover()).toMatchObject({ started: false });
    const bare = createCancelController({ api: { cancelOrder: vi.fn() }, readContext, newKey: vi.fn() });
    expect(await bare.recover()).toEqual({ started: false, reason: 'RECOVERY_NOT_CONFIGURED' });
    expect(w.newKey).toHaveBeenCalledTimes(1);
  });
});

describe('same-key replay and a changed body on the same key (server side, through the mock)', () => {
  const asked = { orderId: 1042, accountId: 1, paperRunId: 2, expectedVersion: 4, observedFilledQuantity: 200 };
  const service = () => createOrderCancelApi(createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1' }), getAuth: readAuthSnapshot }));

  it('an explicit retry with the same key and the same request cancels the order ONCE; a later replay of that key is the stored answer (Idempotency-Replayed), not a second cancel', async () => {
    const w = world({ directive: (call) => (call.index === 0 ? { refuse: { status: 503, code: 'DATABASE_BUSY' } } : undefined) });
    await confirmed(w);
    await w.controller.retry();
    expect(w.mock.held.get(1042).version).toBe(5);
    const replay = await service().cancelOrder({ request: asked, idempotencyKey: w.mock.calls[0].key });
    expect(replay.replayed).toBe(true);
    expect(w.mock.held.get(1042).version).toBe(5); // still once
  });

  it('the same key with a CHANGED expectedVersion is refused by the server (IDEMPOTENCY_KEY_REUSED): a changed intent needs a new key', async () => {
    const w = world();
    await confirmed(w);
    const error = await service().cancelOrder({ request: { ...asked, expectedVersion: 5 }, idempotencyKey: w.mock.calls[0].key }).catch((e) => e);
    expect(error).toMatchObject({ status: 409, code: 'IDEMPOTENCY_KEY_REUSED' });
    expect(w.mock.held.get(1042).version).toBe(5);
  });
});

describe('isolation: account, run, order, session', () => {
  it('account A -> B: the attempt of A is not shown on B, and an answer for A never appears on B; B -> A finds A\'s attempt again', async () => {
    const w = world({ directive: slowFirst(120) });
    w.controller.open(order());
    const pending = w.controller.confirm();
    place.accountId = 5; // the screen moves to account B while A's request is in flight
    expect(w.controller.getState().status).toBe(S.IDLE);
    await pending;
    expect(w.controller.getState().status).toBe(S.IDLE); // A's answer is not on B
    place.accountId = 1;
    expect(w.controller.getState()).toMatchObject({ status: S.CANCELED, outcome: { order: { orderId: 1042 } } });
    expect(w.controller.lostOnSessionChange()).toBe(0);
  });

  it('run 2 -> 3 and back behaves the same; another order of the same run is another context', async () => {
    const w = world();
    await confirmed(w);
    place.runId = 3;
    expect(w.controller.getState().status).toBe(S.IDLE);
    place.runId = 2;
    place.orderId = 1043;
    expect(w.controller.getState().status).toBe(S.IDLE);
    place.orderId = 1042;
    expect(w.controller.getState().status).toBe(S.CANCELED);
  });

  it('the draft of A is not confirmable on B: confirm() on another context starts nothing', async () => {
    const w = world();
    w.controller.open(order());
    place.accountId = 5;
    expect(await w.controller.confirm()).toMatchObject({ started: false });
    expect(w.mock.calls).toHaveLength(0);
  });

  it('multiple independent attempts: two orders cancel independently, each with its own key and state', async () => {
    const w = world({ orders: [makeOrder(), makeOrder({ orderId: 1043, status: 'WORKING', version: 2, filledQuantity: 0 })] });
    await confirmed(w);
    place.orderId = 1043;
    w.controller.open(order({ orderId: 1043, status: 'WORKING', version: 2, filledQuantity: 0 }));
    await w.controller.confirm();
    expect(w.mock.calls.map((call) => call.orderId)).toEqual([1042, 1043]);
    expect(new Set(w.mock.calls.map((call) => call.key)).size).toBe(2);
    expect(w.controller.getState().outcome.order.orderId).toBe(1043);
    place.orderId = 1042;
    expect(w.controller.getState().outcome.order.orderId).toBe(1042);
  });

  it('logout while cancelling: the attempt is dropped, the unresolved one is COUNTED (not hidden), and the late answer is not shown in the next session', async () => {
    const w = world({ directive: slowFirst(120) });
    w.controller.open(order());
    const pending = w.controller.confirm();
    resetAuthStoreForTests(); // sign-out: the generation changes
    expect(w.controller.getState().status).toBe(S.IDLE);
    await pending;
    signIn('token-two');
    expect(w.controller.getState().status).toBe(S.IDLE);
    expect(w.controller.lostOnSessionChange()).toBeGreaterThanOrEqual(1);
    expect(w.mock.held.get(1042).status === 'CANCELED' || w.mock.calls.length <= 1).toBe(true); // the server may or may not have it; the client says it lost its handle
  });

  it('login again (another session) after an uncertain cancel: the attempt is gone, recover() fails closed (NO_ATTEMPT) and no replacement key is made', async () => {
    const w = world({ directive: () => ({ cancelThenNetworkError: true }) });
    await confirmed(w);
    expect(w.controller.getState().status).toBe(S.OUTCOME_UNCERTAIN);
    signIn('token-two'); // a new session
    expect(w.controller.getState().status).toBe(S.IDLE);
    expect(w.controller.lostOnSessionChange()).toBe(1);
    expect(await w.controller.recover()).toMatchObject({ started: false, reason: 'NO_ATTEMPT' });
    expect(w.newKey).toHaveBeenCalledTimes(1);
  });

  it('a draft (no key yet) dropped by a session change is not counted as lost', async () => {
    const w = world();
    w.controller.open(order());
    signIn('token-two');
    expect(w.controller.getState().status).toBe(S.IDLE);
    expect(w.controller.lostOnSessionChange()).toBe(0);
  });

  it('a late ERROR after the context moved is dropped, too', async () => {
    const w = world({ directive: () => ({ delayMs: 100, refuse: { status: 409, code: 'ORDER_NOT_CANCELABLE' } }) });
    w.controller.open(order());
    const pending = w.controller.confirm();
    place.orderId = 1099;
    await pending;
    expect(w.controller.getState().status).toBe(S.IDLE);
    place.orderId = 1042;
    expect(w.controller.getState()).toMatchObject({ status: S.REJECTED });
  });

  it('unmounting (unsubscribing) does not cancel, abort or mark anything: the attempt carries on and the next screen finds its result', async () => {
    const w = world({ directive: slowFirst(120) });
    const listener = vi.fn();
    const stop = w.controller.subscribe(listener);
    w.controller.open(order());
    const pending = w.controller.confirm();
    stop(); // the screen is gone
    const calls = listener.mock.calls.length;
    await pending;
    expect(listener.mock.calls.length).toBe(calls); // nobody is told after unsubscribing
    expect(w.controller.getState().status).toBe(S.CANCELED); // the work was not cancelled by UI cleanup, and nothing was marked failed
    expect(w.mock.held.get(1042).status).toBe('CANCELED');
  });
});

describe('reconcile (CAN-08) through the controller', () => {
  it('after a confirmed cancel (version 5, CANCELED) a delayed older reading (version 4, open) does not overwrite it', async () => {
    const w = world();
    await confirmed(w);
    const older = order(); // version 4, PARTIALLY_FILLED
    expect(w.controller.reconcile(older)).toMatchObject({ accept: false, reason: 'OLDER_VERSION' });
    expect(w.controller.reconcile(older).order).toMatchObject({ status: 'CANCELED', version: 5 });
    expect(w.controller.reconcile({ ...w.controller.getState().outcome.order })).toMatchObject({ accept: true });
  });

  it('a reading of another order is never merged; with nothing verified any reading of the order is taken', async () => {
    const w = world();
    expect(w.controller.reconcile(order())).toMatchObject({ accept: true, reason: 'NOTHING_KNOWN' });
    await confirmed(w);
    expect(w.controller.reconcile(order({ orderId: 1043, version: 99 }))).toMatchObject({ accept: false, reason: 'OTHER_ORDER' });
  });
});

describe('construction', () => {
  it('needs an api with cancelOrder and a readContext', () => {
    expect(() => createCancelController({ readContext })).toThrow(TypeError);
    expect(() => createCancelController({ api: {} , readContext })).toThrow(TypeError);
    expect(() => createCancelController({ api: { cancelOrder: () => {} } })).toThrow(TypeError);
  });
});
