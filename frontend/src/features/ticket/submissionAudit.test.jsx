// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server.js';
import { createAuthTransport } from '../../services/authTransport.js';
import { readAuthSnapshot } from '../../services/authTransportSetup.js';
import { createHttpClient } from '../../services/httpClient.js';
import { createOrderRecoveryApi } from '../../services/orderRecoveryApi.js';
import { createOrderSubmissionApi } from '../../services/orderSubmissionApi.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests, useWorkspaceStore } from '../../stores/useWorkspaceStore.js';
import { CUSTOMER, sessionOf } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { createSubmissionMock } from '../../test/submissionMock.js';
import { newIdempotencyKey } from '../../utils/idempotencyKey.js';
import { buildPlaceOrderRequest } from '../../utils/placeOrderContract.js';
import { submissionContextOf } from './submissionContext.js';
import { createSubmissionController } from './submissionController.js';
import { SUBMISSION_STATUS as S } from './submissionModel.js';

/**
 * Batch 14d audit tests: the intent rules (Task C) that the earlier files did not pin down, and the KEY-LOSS MATRIX (Task D, SUB-04 / SUB-12). The matrix does not claim safety: where a key is lost it asserts the loss AND what the user can then
 * do, including the duplicate order that a new submit would make. It is the evidence behind the production activation blockers in docs/batches/batch-14-order-submission.md §20. Isolated: real stores, real service, the MSW mock of src/test.
 */
setupMockServer();

const A = { accountId: 1, paperRunId: 2 };
const request = (account = A, over = {}) => buildPlaceOrderRequest({ ...account, instrumentId: 3, side: 'BUY', price: '5500.00', shares: '500', ...over }).request;
const signIn = (token = 'token-one') => useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: token }));
const lost = { createThenNetworkError: true };

beforeEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  signIn();
  useWorkspaceStore.getState().setAccounts([{ accountId: 1, activeRun: { paperRunId: 2 } }, { accountId: 3, activeRun: { paperRunId: 6 } }]);
  useWorkspaceStore.getState().selectAccount(1);
});
afterEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
});

const readContext = () => {
  const { accountId, runId } = useWorkspaceStore.getState();
  return submissionContextOf({ authGeneration: useAuthStore.getState().generation, accountId, runId });
};
/** One "browser tab": a controller with its own memory over the same server mock. A second call to `tab()` with the same mock is a reload. */
function tab(mock, { newKey = vi.fn(newIdempotencyKey), timeoutMs } = {}) {
  const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1', timeoutMs }), getAuth: readAuthSnapshot });
  const reads = Object.freeze({ get: (path, options = {}) => transport.get(path, { ...options, auth: 'bearer' }) });
  return { controller: createSubmissionController({ api: createOrderSubmissionApi(transport), recovery: createOrderRecoveryApi(reads), readContext, newKey }), newKey };
}
const serverWith = (options) => {
  const mock = createSubmissionMock(options);
  server.use(...mock.handlers);
  return mock;
};

describe('Task C: one intent, one key; the payload says nothing about the intent', () => {
  it('two SEPARATE intents with the SAME payload get two keys and make two orders (the accepted one is dismissed, the next is deliberate)', async () => {
    const mock = serverWith();
    const { controller, newKey } = tab(mock);
    await controller.submit(request());
    controller.dismiss();
    await controller.submit(request());
    expect(newKey).toHaveBeenCalledTimes(2);
    expect(new Set(mock.calls.map((call) => call.key)).size).toBe(2);
    expect(mock.created).toHaveLength(2);
    expect(mock.calls[0].body).toEqual(mock.calls[1].body); // identical payloads, different intents
  });
  it('one intent, many triggers in the same tick (submit, retry, recover, submit again): exactly ONE POST and ONE key', async () => {
    const mock = serverWith({ directive: () => ({ delayMs: 60 }) });
    const { controller, newKey } = tab(mock);
    const results = await Promise.all([controller.submit(request()), controller.retry(), controller.recover(), controller.submit(request()), controller.submit(request({ accountId: 1, paperRunId: 2 }, { shares: '600' }))]);
    expect(results.filter((result) => result.started)).toHaveLength(1);
    expect(mock.calls).toHaveLength(1);
    expect(newKey).toHaveBeenCalledTimes(1);
    expect(mock.created).toHaveLength(1);
  });
  it('a changed payload can never ride on an old key: the model refuses it, and the server answers 409 IDEMPOTENCY_KEY_REUSED if one tried', async () => {
    const mock = serverWith();
    const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1' }), getAuth: readAuthSnapshot });
    const send = createOrderSubmissionApi(transport);
    const key = newIdempotencyKey();
    await send.placeOrder({ request: request(), idempotencyKey: key });
    await expect(send.placeOrder({ request: request(A, { shares: '600' }), idempotencyKey: key })).rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCY_KEY_REUSED' });
    expect(mock.created).toHaveLength(1);
  });
});

describe('Task D: the KEY-LOSS MATRIX (what survives, what is lost, what a user can then do)', () => {
  /** An attempt whose answer was lost: the order EXISTS on the server and the tab holds its key. */
  async function uncertain(options = {}) {
    const mock = serverWith({ directive: () => lost, ...options });
    const t = tab(mock);
    await t.controller.submit(request());
    expect(t.controller.getState().status).toBe(S.OUTCOME_UNCERTAIN);
    return { mock, ...t };
  }

  it('RELOAD (a new tab memory): the attempt and its key are GONE; recovery is impossible (NO_ATTEMPT); and a user who submits again makes a SECOND ORDER (the duplicate risk, not prevented)', async () => {
    const { mock } = await uncertain();
    const reloaded = tab(mock); // memory is empty: nothing is persisted, by decision (SUB-04)
    expect(reloaded.controller.getState().status).toBe(S.IDLE);
    expect(await reloaded.controller.recover()).toEqual({ started: false, reason: 'NO_ATTEMPT' });
    expect(mock.reads).toHaveLength(0);
    await reloaded.controller.submit(request());
    expect(mock.created).toHaveLength(2); // the first order exists AND the new one was made
    expect(new Set(mock.calls.map((call) => call.key)).size).toBe(2);
  });
  it('LOGOUT: dropped and COUNTED; the order exists; nothing of it appears in the next session', async () => {
    const { mock, controller } = await uncertain();
    useAuthStore.getState().clearSession();
    expect(controller.getState().status).toBe(S.IDLE);
    expect(controller.lostOnSessionChange()).toBe(1);
    expect(mock.created).toHaveLength(1);
  });
  it('LOGIN AGAIN: the new session starts empty; recovery fails closed; a new submit is a new intent (duplicate risk)', async () => {
    const { mock, controller, newKey } = await uncertain();
    useAuthStore.getState().clearSession();
    signIn('token-two');
    useWorkspaceStore.getState().setAccounts([{ accountId: 1, activeRun: { paperRunId: 2 } }]);
    useWorkspaceStore.getState().selectAccount(1);
    expect(controller.getState().status).toBe(S.IDLE);
    expect(await controller.recover()).toEqual({ started: false, reason: 'NO_ATTEMPT' });
    await controller.submit(request());
    expect(newKey).toHaveBeenCalledTimes(2);
    expect(mock.created).toHaveLength(2);
  });
  it('SESSION EXPIRATION (the server ended the session): the same loss as a logout (the generation changes), counted', async () => {
    const { controller } = await uncertain();
    expect(useAuthStore.getState().endSession('SESSION_EXPIRED', useAuthStore.getState().generation)).toBe(true);
    expect(controller.getState().status).toBe(S.IDLE);
    expect(controller.lostOnSessionChange()).toBe(1);
  });
  it('ACCOUNT SWITCH and back: the attempt SURVIVES in memory and can be recovered (nothing is lost)', async () => {
    const { mock, controller } = await uncertain();
    useWorkspaceStore.getState().selectAccount(3);
    expect(controller.getState().status).toBe(S.IDLE);
    useWorkspaceStore.getState().selectAccount(1);
    expect(controller.getState().status).toBe(S.OUTCOME_UNCERTAIN);
    await controller.recover();
    expect(controller.getState().status).toBe(S.ACCEPTED);
    expect(mock.created).toHaveLength(1);
  });
  it('RUN SWITCH and back (the same account, another run): the attempt of the old run SURVIVES and is reachable again; while on the other run the screen shows nothing of it (SUB-19: nothing lists it)', async () => {
    const { controller } = await uncertain();
    useWorkspaceStore.getState().setRuns(1, [{ paperRunId: 2 }, { paperRunId: 7 }]);
    expect(useWorkspaceStore.getState().selectRun(7)).toBe(true);
    expect(controller.getState().status).toBe(S.IDLE);
    expect(controller.lostOnSessionChange()).toBe(0);
    useWorkspaceStore.getState().selectRun(2);
    expect(controller.getState().status).toBe(S.OUTCOME_UNCERTAIN);
  });
  it('A RUN THAT IS REPLACED (the old run ends): the attempt is not lost, but no screen of the new run can reach it; the user can only find the order in the order list of the old run', async () => {
    const { controller } = await uncertain();
    useWorkspaceStore.getState().setRuns(1, [{ paperRunId: 9 }]); // run 2 is no longer one of the account's runs
    expect(useWorkspaceStore.getState().runId).toBeNull();
    useWorkspaceStore.getState().selectRun(9);
    expect(useWorkspaceStore.getState().runId).toBe(9);
    expect(controller.getState().status).toBe(S.IDLE);
    expect(controller.lostOnSessionChange()).toBe(0); // retained, but unreachable from the new run's context
    expect(await controller.recover()).toEqual({ started: false, reason: 'NO_ATTEMPT' });
  });
  it('NAVIGATION and UNMOUNT: only the listening stops; the attempt and the answer survive', async () => {
    const mock = serverWith({ directive: () => ({ delayMs: 60 }) });
    const { controller } = tab(mock);
    const listener = vi.fn();
    const stop = controller.subscribe(listener);
    const pending = controller.submit(request());
    stop();
    await pending;
    expect(controller.getState().status).toBe(S.ACCEPTED);
  });
  it('a DELAYED server answer after the session changed is dropped, never shown in the new session (and the order exists)', async () => {
    const mock = serverWith({ directive: () => ({ delayMs: 80 }) });
    const { controller } = tab(mock);
    const pending = controller.submit(request());
    useAuthStore.getState().clearSession();
    signIn('token-two');
    await pending;
    expect(controller.getState().status).toBe(S.IDLE);
    expect(JSON.stringify(controller.getState())).not.toContain('1000');
    expect(controller.lostOnSessionChange()).toBe(1);
    expect(mock.created).toHaveLength(1);
  });
  it('the answers to the audit questions, stated as the evidence they come from: what survives is the in-memory attempt within one session and one tab; everything else is lost, and a loss allows an unsafe new order', async () => {
    const { mock } = await uncertain();
    const sameTab = tab(mock);
    await sameTab.controller.submit(request());
    expect(mock.created).toHaveLength(2); // key loss allows a duplicate order: this is why SUB-04 / SUB-12 block production activation
  });
});
