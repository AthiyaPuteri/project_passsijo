// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createOrderRecoveryApi } from '../../services/orderRecoveryApi.js';
import { createOrderSubmissionApi } from '../../services/orderSubmissionApi.js';
import { createAuthTransport } from '../../services/authTransport.js';
import { readAuthSnapshot } from '../../services/authTransportSetup.js';
import { createHttpClient } from '../../services/httpClient.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { createSubmissionMock } from '../../test/submissionMock.js';
import { newIdempotencyKey } from '../../utils/idempotencyKey.js';
import { buildPlaceOrderRequest } from '../../utils/placeOrderContract.js';
import { createSubmissionController } from './submissionController.js';
import { SUBMISSION_STATUS as S } from './submissionModel.js';

/**
 * The controller with the real service, HTTP client and auth transport against the isolated mock of POST /orders (src/test/submissionMock.js; its directives are test mechanisms, not API guarantees).
 * The context is read from the REAL auth store (the generation) plus a small object the test changes by hand (account and run).
 */
setupMockServer();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const request = (over = {}) => buildPlaceOrderRequest({ accountId: 1, paperRunId: 2, instrumentId: 3, side: 'BUY', price: '5500.00', shares: '500', ...over }).request;
const signIn = (token = 'token-one') => useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: token }));

let place; // where the screen is: account and run
beforeEach(() => {
  place = { accountId: 1, runId: 2 };
  resetAuthStoreForTests();
  signIn();
});
afterEach(() => resetAuthStoreForTests());

const readContext = () => {
  const { generation } = useAuthStore.getState();
  return { key: `${generation}:${place.accountId}:${place.runId}`, authGeneration: generation, accountId: place.accountId, runId: place.runId };
};

function world({ newKey = vi.fn(newIdempotencyKey), timeoutMs, ...mockOptions } = {}) {
  const mock = createSubmissionMock(mockOptions);
  server.use(...mock.handlers);
  const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1', timeoutMs }), getAuth: readAuthSnapshot });
  const reads = Object.freeze({ get: (path, options = {}) => transport.get(path, { ...options, auth: 'bearer' }) });
  const controller = createSubmissionController({ api: createOrderSubmissionApi(transport), recovery: createOrderRecoveryApi(reads), readContext, newKey });
  return { mock, controller, newKey };
}
const slowFirst = (ms = 120) => (call) => (call.index === 0 ? { delayMs: ms } : undefined);

describe('the happy path and what ACCEPTED means', () => {
  it('IDLE -> SUBMITTING -> ACCEPTED, with the order as given and executed:false (received, not executed or settled)', async () => {
    const { controller, mock } = world();
    expect(controller.getState().status).toBe(S.IDLE);
    const seen = [];
    controller.subscribe(() => seen.push(controller.getState().status));
    expect(await controller.submit(request())).toEqual({ started: true });
    expect(seen).toEqual([S.SUBMITTING, S.ACCEPTED]);
    const state = controller.getState();
    expect(state.outcome).toMatchObject({ kind: 'ACCEPTED', executed: false, replayed: false, order: { orderId: 1000, status: 'PENDING_ACK' } });
    expect(mock.created).toHaveLength(1);
  });
  it('after ACCEPTED a new submit is refused until the screen dismisses; the next submit is a NEW intent with a NEW key', async () => {
    const { controller, mock, newKey } = world();
    await controller.submit(request());
    expect(await controller.submit(request())).toEqual({ started: false, reason: 'ALREADY_ACCEPTED' });
    expect(controller.dismiss()).toEqual({ done: true });
    expect(controller.getState().status).toBe(S.IDLE);
    await controller.submit(request());
    expect(newKey).toHaveBeenCalledTimes(2);
    expect(new Set(mock.calls.map((call) => call.key)).size).toBe(2);
  });
});

describe('duplicate clicks and the key of an attempt', () => {
  it('two clicks in the same tick send ONE request: the second is refused as IN_FLIGHT', async () => {
    const { controller, mock } = world({ directive: slowFirst(60) });
    const first = controller.submit(request());
    const second = await controller.submit(request());
    expect(second).toEqual({ started: false, reason: 'IN_FLIGHT' });
    await first;
    expect(mock.calls).toHaveLength(1);
    expect(mock.created).toHaveLength(1);
  });
  it('submit() is ALWAYS a new intent: after a definite REJECTED, the same payload again gets a NEW key (the same payload can be a second order on purpose), and so does a changed one', async () => {
    const { controller, mock, newKey } = world({ directive: (call) => (call.index < 2 ? { refuse: { status: 409, code: 'INSUFFICIENT_SHARES' } } : undefined) });
    await controller.submit(request());
    expect(controller.getState().status).toBe(S.REJECTED);
    await controller.submit(request()); // identical payload: a new intent
    expect(newKey).toHaveBeenCalledTimes(2);
    expect(mock.calls[1].key).not.toBe(mock.calls[0].key);
    await controller.submit(request({ shares: '600' }));
    expect(newKey).toHaveBeenCalledTimes(3);
    expect(controller.getState().status).toBe(S.ACCEPTED);
  });
  it('retry() is the SAME intent: it takes no payload, reuses the key and the request, and only exists after a request that made nothing (a 503 the OpenAPI lists)', async () => {
    const { controller, mock, newKey } = world({ directive: (call) => (call.index === 0 ? { refuse: { status: 503, code: 'SERVICE_PAUSED' } } : undefined) });
    await controller.submit(request());
    expect(controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'UNAVAILABLE_NOW' } });
    const keptKey = controller.getState().attempt.key;
    expect(await controller.retry()).toEqual({ started: true });
    expect(controller.getState().status).toBe(S.ACCEPTED);
    expect(newKey).toHaveBeenCalledTimes(1);
    expect(mock.calls.map((call) => call.key)).toEqual([keptKey, keptKey]);
    expect(mock.created).toHaveLength(1);
  });
  it('retry() is refused after a stored refusal, a 400, from IDLE, after ACCEPTED and while uncertain (nothing is sent)', async () => {
    for (const [directive, expected] of [[{ refuse: { status: 409, code: 'INSUFFICIENT_SHARES' } }, 'RETRY_NOT_ALLOWED_HERE'], [{ refuse: { status: 400, code: 'VALIDATION_FAILED' } }, 'RETRY_NOT_ALLOWED_HERE'], [{ createThenNetworkError: true }, 'RETRY_NOT_ALLOWED_HERE'], [undefined, 'RETRY_NOT_ALLOWED_HERE']]) {
      const { controller, mock } = world({ directive: () => directive });
      expect(await controller.retry()).toMatchObject({ started: false }); // IDLE
      await controller.submit(request());
      const calls = mock.calls.length;
      expect(await controller.retry()).toEqual({ started: false, reason: expected });
      expect(mock.calls).toHaveLength(calls);
    }
  });
  it('AUTH_REQUIRED (an expired token): nothing was created; retry() sends the SAME key again and the same request (the mock still calls the token expired, so the answer is the same 401)', async () => {
    const { controller, mock, newKey } = world({ expiredTokens: new Set(['token-one']) });
    await controller.submit(request());
    expect(controller.getState()).toMatchObject({ status: S.AUTH_REQUIRED, outcome: { kind: 'AUTH_REQUIRED', code: 'TOKEN_EXPIRED' } });
    const keptKey = controller.getState().attempt.key;
    expect(await controller.retry()).toEqual({ started: true });
    expect(controller.getState().attempt.key).toBe(keptKey);
    expect(newKey).toHaveBeenCalledTimes(1);
    expect(mock.created).toHaveLength(0);
  });
  it('AUTH_REQUIRED then a renewed session (another generation): the old attempt is dropped (nothing was created, so nothing is lost) and a submit there is a new attempt', async () => {
    const { controller, mock, newKey } = world({ expiredTokens: new Set(['token-one']) });
    await controller.submit(request());
    signIn('token-two');
    expect(controller.getState().status).toBe(S.IDLE);
    expect(controller.lostOnSessionChange()).toBe(0); // AUTH_REQUIRED is not an unresolved attempt
    await controller.submit(request());
    expect(controller.getState().status).toBe(S.ACCEPTED);
    expect(mock.created).toHaveLength(1);
    expect(newKey).toHaveBeenCalledTimes(2);
  });
  it('without a secure generator nothing is sent: SECURE_KEY_UNAVAILABLE', async () => {
    const { controller, mock } = world({ newKey: () => { throw new TypeError('SECURE_KEY_UNAVAILABLE'); } });
    expect(await controller.submit(request())).toEqual({ started: false, reason: 'SECURE_KEY_UNAVAILABLE' });
    expect(mock.calls).toHaveLength(0);
    expect(controller.getState().status).toBe(S.IDLE);
  });
  it('a request that is not valid, or is for another account or run than the screen, is refused before anything is sent', async () => {
    const { controller, mock } = world();
    expect(await controller.submit({ ...request(), status: 'FILLED' })).toEqual({ started: false, reason: 'INVALID_REQUEST' });
    expect(await controller.submit(request({ accountId: 9 }))).toEqual({ started: false, reason: 'CONTEXT_MISMATCH' });
    expect(await controller.submit(request({ paperRunId: 9 }))).toEqual({ started: false, reason: 'CONTEXT_MISMATCH' });
    expect(mock.calls).toHaveLength(0);
  });
});

describe('an uncertain outcome holds its key and is never retried by itself', () => {
  it.each([
    ['a network failure', { networkError: true }, 'NETWORK'],
    ['a lost response', { createThenNetworkError: true }, 'NETWORK'],
    ['an unreadable 201', { unreadable: true }, 'UNREADABLE_RESPONSE'],
  ])('%s -> OUTCOME_UNCERTAIN (reason %s): not failed, not rejected', async (_name, directive, reason) => {
    const { controller, mock } = world({ directive: () => directive });
    await controller.submit(request());
    const state = controller.getState();
    expect(state.status).toBe(S.OUTCOME_UNCERTAIN);
    expect(state.outcome).toMatchObject({ kind: 'OUTCOME_UNCERTAIN', reason });
    expect(mock.calls).toHaveLength(1);
  });
  it('a timeout is uncertain, and the server may still make the order afterwards', async () => {
    const { controller, mock } = world({ timeoutMs: 40, directive: slowFirst(250) });
    await controller.submit(request());
    expect(controller.getState().status).toBe(S.OUTCOME_UNCERTAIN);
    await sleep(400);
    expect(mock.created).toHaveLength(1); // uncertain is not failed: the order exists
    expect(controller.getState().status).toBe(S.OUTCOME_UNCERTAIN); // and the screen still does not claim to know
  });
  it('a new submit is refused (UNRESOLVED) with no request and no new key; the attempt and its key stay; dismiss is refused', async () => {
    const { controller, mock, newKey } = world({ directive: () => ({ createThenNetworkError: true }) });
    await controller.submit(request());
    const keptKey = controller.getState().attempt.key;
    expect(await controller.submit(request())).toEqual({ started: false, reason: 'UNRESOLVED' });
    expect(await controller.submit(request({ shares: '600' }))).toEqual({ started: false, reason: 'UNRESOLVED' });
    expect(controller.dismiss()).toEqual({ done: false, reason: 'DISMISS_NOT_ALLOWED_HERE' });
    expect(controller.getState().attempt.key).toBe(keptKey);
    expect(newKey).toHaveBeenCalledTimes(1);
    expect(mock.calls).toHaveLength(1);
    expect(mock.created).toHaveLength(1);
  });
  it('an answer this code does not know (a plain 500, an unknown 409 code) is uncertain, not a definite failure', async () => {
    for (const refuse of [{ status: 500, code: 'INTERNAL_ERROR' }, { status: 409, code: 'SOMETHING_NEW' }]) {
      const { controller } = world({ directive: () => ({ refuse }) });
      await controller.submit(request());
      expect(controller.getState()).toMatchObject({ status: S.OUTCOME_UNCERTAIN, outcome: { reason: 'UNRECOGNIZED' } });
    }
  });
});

describe('the attempt is not the screen: account, run and session', () => {
  it('account A -> B while the POST is pending: B never sees A\'s attempt or answer; A shows it again when the screen is back', async () => {
    const { controller, mock } = world({ directive: slowFirst() });
    const pending = controller.submit(request());
    place = { accountId: 2, runId: 5 }; // the screen moves to account B
    expect(controller.getState().status).toBe(S.IDLE);
    await pending;
    expect(controller.getState().status).toBe(S.IDLE); // the answer for A did not land on B
    expect(JSON.stringify(controller.getState())).not.toContain('1000');
    place = { accountId: 1, runId: 2 };
    expect(controller.getState()).toMatchObject({ status: S.ACCEPTED, outcome: { order: { orderId: 1000 } } });
    expect(mock.calls).toHaveLength(1);
  });
  it('a delayed ERROR from the old context is applied to the old context only', async () => {
    const { controller } = world({ directive: (call) => (call.index === 0 ? { delayMs: 100, refuse: { status: 409, code: 'INSUFFICIENT_BUYING_POWER' } } : undefined) });
    const pending = controller.submit(request());
    place = { accountId: 2, runId: 5 };
    await pending;
    expect(controller.getState().status).toBe(S.IDLE);
    place = { accountId: 1, runId: 2 };
    expect(controller.getState()).toMatchObject({ status: S.REJECTED, outcome: { category: 'FUNDS' } });
  });
  it('run 1 -> 2 of the same account is another context as well', async () => {
    const { controller } = world({ directive: slowFirst() });
    const pending = controller.submit(request());
    place = { accountId: 1, runId: 3 };
    await pending;
    expect(controller.getState().status).toBe(S.IDLE);
    place = { accountId: 1, runId: 2 };
    expect(controller.getState().status).toBe(S.ACCEPTED);
  });
  it('rapid switching A -> B -> C -> A while pending: the answer lands only on A', async () => {
    const { controller } = world({ directive: slowFirst(150) });
    const pending = controller.submit(request());
    const seen = [];
    for (const next of [{ accountId: 2, runId: 5 }, { accountId: 3, runId: 6 }, { accountId: 2, runId: 5 }]) {
      place = next;
      seen.push(controller.getState().status);
      await sleep(20);
    }
    await pending;
    seen.push(controller.getState().status); // still on account 2
    place = { accountId: 1, runId: 2 };
    expect(seen).toEqual([S.IDLE, S.IDLE, S.IDLE, S.IDLE]);
    expect(controller.getState().status).toBe(S.ACCEPTED);
  });
  it('an answer for A that arrives while B is itself SUBMITTING does not touch B: B stays SUBMITTING with its own attempt until its own answer comes', async () => {
    const { controller, mock } = world({ directive: (call) => ({ delayMs: call.index === 0 ? 80 : 300 }) });
    const forA = controller.submit(request());
    await sleep(10);
    place = { accountId: 2, runId: 5 };
    const forB = controller.submit(request({ accountId: 2, paperRunId: 5 }));
    const keyOfB = controller.getState().attempt.key;
    await forA; // A's answer has arrived; B's is still 200 ms away
    expect(controller.getState()).toMatchObject({ status: S.SUBMITTING, outcome: null });
    expect(controller.getState().attempt.key).toBe(keyOfB);
    await forB;
    expect(controller.getState().outcome.order.accountId).toBe(2);
    place = { accountId: 1, runId: 2 };
    expect(controller.getState().outcome.order.accountId).toBe(1);
    expect(mock.created).toHaveLength(2);
  });
  it('a second account can submit while the first is pending (each context has its own attempt) with its own key', async () => {
    const { controller, mock } = world({ directive: slowFirst(100) });
    const first = controller.submit(request());
    place = { accountId: 2, runId: 5 };
    await controller.submit(request({ accountId: 2, paperRunId: 5 }));
    await first;
    expect(mock.created).toHaveLength(2);
    expect(new Set(mock.calls.map((call) => call.key)).size).toBe(2);
  });
  it('LOGOUT while the POST is pending: the answer is dropped, nothing of that session is shown, the lost attempt is COUNTED, and the order exists on the server', async () => {
    const { controller, mock } = world({ directive: slowFirst() });
    const pending = controller.submit(request());
    useAuthStore.getState().clearSession();
    expect(controller.getState().status).toBe(S.IDLE);
    await pending;
    expect(controller.getState().status).toBe(S.IDLE);
    expect(controller.lostOnSessionChange()).toBe(1);
    expect(mock.created).toHaveLength(1); // logout is not proof of failure: the order was made
  });
  it('LOGIN AGAIN: the new session starts empty and sends nothing by itself; a submit there is a NEW attempt (the client lost the old handle: SUB-04)', async () => {
    const { controller, mock, newKey } = world({ directive: slowFirst() });
    const pending = controller.submit(request());
    useAuthStore.getState().clearSession();
    signIn('token-two');
    await pending;
    expect(controller.getState().status).toBe(S.IDLE);
    expect(mock.calls).toHaveLength(1); // no automatic second request, no automatic key
    expect(newKey).toHaveBeenCalledTimes(1);
    await controller.submit(request());
    expect(newKey).toHaveBeenCalledTimes(2); // only the user's own submit makes a new key
    expect(mock.created).toHaveLength(2); // and that is the duplicate order the lost handle can cause
  });
  it('an unresolved attempt of an old session is dropped and counted when the session changes, even with no request in flight', async () => {
    const { controller } = world({ directive: () => ({ createThenNetworkError: true }) });
    await controller.submit(request());
    expect(controller.getState().status).toBe(S.OUTCOME_UNCERTAIN);
    useAuthStore.getState().clearSession();
    signIn('token-two');
    expect(controller.getState().status).toBe(S.IDLE);
    expect(controller.lostOnSessionChange()).toBe(1);
  });
  it('UNMOUNT while pending: unsubscribing stops the listening, never the request, and nothing is marked failed', async () => {
    const { controller, mock } = world({ directive: slowFirst() });
    const listener = vi.fn();
    const stop = controller.subscribe(listener);
    const pending = controller.submit(request());
    stop();
    const calls = listener.mock.calls.length;
    await pending;
    expect(listener.mock.calls.length).toBe(calls); // no call after unsubscribe
    expect(mock.created).toHaveLength(1);
    expect(controller.getState().status).toBe(S.ACCEPTED); // the controller still knows when the screen comes back
  });
  it('the controller never aborts or cancels: there is no cancel, abort or reset in its surface ("abandon" only lets go of the note)', () => {
    const { controller } = world();
    expect(Object.keys(controller).sort()).toEqual(['abandon', 'dismiss', 'dismissNote', 'getNote', 'getState', 'lostOnSessionChange', 'recover', 'retry', 'submit', 'subscribe']); // Batch 17b-PM: getNote and dismissNote (an order note that expired on this device)
  });
});
