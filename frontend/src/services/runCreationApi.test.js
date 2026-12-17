// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { setupMockServer } from '../test/mockServer.js';
import { createNewRunMock, ILLUSTRATIVE_STARTING_CASH } from '../test/newRunMock.js';
import { newIdempotencyKey } from '../utils/idempotencyKey.js';
import { buildNewRunRequest } from '../utils/newRunContract.js';
import { AppError, ERROR_CODES } from './appError.js';
import { createAuthTransport } from './authTransport.js';
import { readAuthSnapshot } from './authTransportSetup.js';
import { createHttpClient } from './httpClient.js';
import { createRunCreationApi } from './runCreationApi.js';

/**
 * The new-run service with the real HTTP client and auth transport against the isolated mock of POST /accounts/{id}/runs (src/test/newRunMock.js: what is OpenAPI, what is backend code and what is a test mechanism is written there).
 * These tests prove what the FRONTEND sends and how it reads what comes back. They do not prove how the real server behaves.
 */
setupMockServer();

const request = (over = {}) => buildNewRunRequest({ accountId: 1, currentPaperRunId: 2, ...over }).request;
const signIn = (token = 'token-one') => useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: token }));
const key = () => newIdempotencyKey();
const rejects = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
};

beforeEach(() => {
  resetAuthStoreForTests();
  signIn();
});
afterEach(() => resetAuthStoreForTests());

function world(options = {}) {
  const mock = createNewRunMock(options);
  server.use(...mock.handlers);
  const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1' }), getAuth: readAuthSnapshot });
  return { mock, api: createRunCreationApi(transport) };
}

describe('what is sent (OpenAPI: POST /accounts/{accountId}/runs)', () => {
  it('one POST to the account\'s runs path, with the Bearer token, the Idempotency-Key header and the body { currentPaperRunId } only', async () => {
    const { api, mock } = world();
    const k = key();
    const answer = await api.createRun({ request: request(), idempotencyKey: k });
    expect(mock.calls).toHaveLength(1);
    const [call] = mock.calls;
    expect(call).toMatchObject({ accountId: 1, key: k, body: { currentPaperRunId: 2 } });
    expect(call.headers.authorization).toBe('Bearer token-one');
    expect(call.headers['idempotency-key']).toBe(k);
    expect(call.headers['content-type']).toMatch(/application\/json/);
    expect(JSON.parse(call.rawBody)).toEqual({ currentPaperRunId: 2 });
    expect(Object.keys(call.body)).toEqual(['currentPaperRunId']);
    expect(answer.run).toMatchObject({ accountId: 1, previousPaperRunId: 2, paperRunId: 3, startingCash: ILLUSTRATIVE_STARTING_CASH });
    expect(answer.replayed).toBe(false);
  });

  it('nothing is sent for a request that is not a new-run request or a key that is not a UUID (INVALID_REQUEST), and no key is made', async () => {
    const { api, mock } = world();
    for (const bad of [{ accountId: 1 }, null, { ...request(), startingCash: '1.00' }, undefined]) {
      expect(await rejects(api.createRun({ request: bad, idempotencyKey: key() }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    }
    for (const badKey of ['nope', '', undefined, null, '11111111-1111-1111-8111-111111111111']) {
      expect(await rejects(api.createRun({ request: request(), idempotencyKey: badKey }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    }
    expect(mock.calls).toHaveLength(0);
  });

  it('sends with replay "never", the bearer scheme, the generation, and no loop: a transport that answers 401 is asked exactly once', async () => {
    const post = vi.fn().mockRejectedValue(new AppError('expired', { status: 401, code: 'TOKEN_EXPIRED' }));
    const error = await rejects(createRunCreationApi({ post }).createRun({ request: request(), idempotencyKey: key(), generation: 3 }));
    expect(error.status).toBe(401);
    expect(post).toHaveBeenCalledTimes(1);
    const [path, body, options] = post.mock.calls[0];
    expect(path).toBe('/accounts/1/runs');
    expect(body).toEqual({ currentPaperRunId: 2 });
    expect(options).toMatchObject({ auth: 'bearer', replay: 'never', generation: 3 });
    expect(Object.keys(options.headers)).toEqual(['Idempotency-Key']);
  });

  it('needs a transport with post', () => {
    expect(() => createRunCreationApi(null)).toThrow(TypeError);
    expect(() => createRunCreationApi({ get: () => {} })).toThrow(TypeError);
  });
});

describe('what a 201 must be to be believed', () => {
  it('the replayed answer (same key, same request) is the stored first answer, marked replayed, and only ONE run is created', async () => {
    const { api, mock } = world();
    const k = key();
    const first = await api.createRun({ request: request(), idempotencyKey: k });
    const second = await api.createRun({ request: request(), idempotencyKey: k });
    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.run).toEqual(first.run);
    expect(mock.held.get(1).runs.map((run) => run.paperRunId)).toEqual([1, 2, 3]); // one new run, not two
  });

  it.each([
    ['unreadable', { unreadable: true }],
    ['an answer about another account', { otherAccount: true }],
    ['an answer that replaces another run', { otherPrevious: true }],
    ['an answer whose new run is the run it replaces', { sameRun: true }],
    ['an answer without the new run\'s id', { noIdentity: true }],
    ['a success that is not 201', { status: 200 }],
  ])('%s is INVALID_RESPONSE with outcomeUncertain (the server may have created the run)', async (_name, plan) => {
    const { api } = world({ directive: () => plan });
    expect(await rejects(api.createRun({ request: request(), idempotencyKey: key() }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
  });

  it.each([[200], [202], [204]])('a success that is not 201 (%s) is INVALID_RESPONSE, uncertain', async (status) => {
    const post = vi.fn().mockResolvedValue({ status, data: { accountId: 1, previousPaperRunId: 2, paperRunId: 3 }, headers: new Headers() });
    expect(await rejects(createRunCreationApi({ post }).createRun({ request: request(), idempotencyKey: key() }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true, status });
  });

  it.each([['an array', []], ['a string', 'created'], ['null', null], ['an answer with a string run id', { accountId: 1, previousPaperRunId: 2, paperRunId: '3' }], ['a bad starting cash', { accountId: 1, previousPaperRunId: 2, paperRunId: 3, startingCash: 1000000 }]])('a 201 body that is %s is not believed', async (_name, data) => {
    const post = vi.fn().mockResolvedValue({ status: 201, data, headers: new Headers() });
    expect(await rejects(createRunCreationApi({ post }).createRun({ request: request(), idempotencyKey: key() }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
  });

  it('only the server\'s own figures are carried: a missing starting cash stays null (never zero) and made-up extras are dropped', async () => {
    const post = vi.fn().mockResolvedValue({ status: 201, data: { accountId: 1, previousPaperRunId: 2, paperRunId: 3, deletedOrders: 4, positions: [], releasedCash: '9.00' }, headers: new Headers() });
    const { run } = await createRunCreationApi({ post }).createRun({ request: request(), idempotencyKey: key() });
    expect(run).toEqual({ accountId: 1, previousPaperRunId: 2, paperRunId: 3, startedAt: null, rulesVersion: null, startingCash: null });
  });
});

describe('how a failure reaches the caller (the transport\'s AppError, untouched)', () => {
  it('RUN_RESET_BLOCKED reaches the caller as a 409 whose blocker details the shared normalizer DROPS (RUN-11): no count, no name, no order id', async () => {
    const { api, mock } = world({ blockers: { OPEN_ORDERS: 2, UNSETTLED_FILLS: 1 } });
    const error = await rejects(api.createRun({ request: request(), idempotencyKey: key() }));
    expect(error).toMatchObject({ status: 409, code: 'RUN_RESET_BLOCKED' });
    expect(error.details.fieldErrors).toEqual([]); // the backend sent [{ blocker, count }]; the shared normalizer keeps only field/issue/message entries
    expect(JSON.stringify(error.details)).not.toMatch(/OPEN_ORDERS|UNSETTLED_FILLS|count/);
    expect(mock.held.get(1).runs.find((run) => run.paperRunId === 2).status).toBe('ACTIVE'); // nothing was changed
  });

  it.each([
    [{ OPEN_ORDERS: 1 }], [{ ACTIVE_RESERVATIONS: 1 }], [{ UNSETTLED_FILLS: 1 }], [{ PENDING_TRANSFERS: 1 }],
  ])('each blocker alone (%j) blocks the reset, with the same code and no run is created', async (blockers) => {
    const { api, mock } = world({ blockers });
    expect(await rejects(api.createRun({ request: request(), idempotencyKey: key() }))).toMatchObject({ status: 409, code: 'RUN_RESET_BLOCKED' });
    expect(mock.held.get(1).runs).toHaveLength(2);
  });

  it('a blocked refusal is STORED: the same key and request replays it (even after the blockers are gone); only a NEW key can succeed', async () => {
    const { api, mock } = world({ blockers: { OPEN_ORDERS: 2 } });
    const k = key();
    await rejects(api.createRun({ request: request(), idempotencyKey: k }));
    mock.setBlockers({});
    expect(await rejects(api.createRun({ request: request(), idempotencyKey: k }))).toMatchObject({ status: 409, code: 'RUN_RESET_BLOCKED' }); // still the stored answer
    expect(mock.held.get(1).runs).toHaveLength(2);
    const fresh = await api.createRun({ request: request(), idempotencyKey: key() });
    expect(fresh.run.paperRunId).toBe(3);
  });

  it('a run that is not the active one gives PAPER_RUN_CLOSED; a second request with a NEW key against the replaced run creates NO second run', async () => {
    const { api, mock } = world();
    await api.createRun({ request: request(), idempotencyKey: key() });
    expect(await rejects(api.createRun({ request: request(), idempotencyKey: key() }))).toMatchObject({ status: 409, code: 'PAPER_RUN_CLOSED' });
    expect(mock.held.get(1).runs.map((run) => run.paperRunId)).toEqual([1, 2, 3]);
  });

  it('the same key with another run to replace is refused by the server (IDEMPOTENCY_KEY_REUSED)', async () => {
    const { api } = world();
    const k = key();
    await api.createRun({ request: request(), idempotencyKey: k });
    expect(await rejects(api.createRun({ request: request({ currentPaperRunId: 3 }), idempotencyKey: k }))).toMatchObject({ status: 409, code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('an account of another user is 404 ACCOUNT_NOT_FOUND; a run the account does not have is 404 PAPER_RUN_NOT_FOUND', async () => {
    expect(await rejects(world({ owner: 'someone-else' }).api.createRun({ request: request(), idempotencyKey: key() }))).toMatchObject({ status: 404, code: 'ACCOUNT_NOT_FOUND' });
    expect(await rejects(world().api.createRun({ request: request({ currentPaperRunId: 9 }), idempotencyKey: key() }))).toMatchObject({ status: 404, code: 'PAPER_RUN_NOT_FOUND' });
  });

  it('a lost connection is NETWORK_ERROR with outcomeUncertain, even though the run WAS started; the service never sends again', async () => {
    const { api, mock } = world({ directive: () => ({ createThenNetworkError: true }) });
    expect(await rejects(api.createRun({ request: request(), idempotencyKey: key() }))).toMatchObject({ code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true });
    expect(mock.calls).toHaveLength(1);
    expect(mock.held.get(1).runs.map((run) => run.paperRunId)).toEqual([1, 2, 3]);
  });

  it('a 401 is not replayed: no run is created', async () => {
    const { api, mock } = world({ expiredTokens: new Set(['token-one']) });
    expect(await rejects(api.createRun({ request: request(), idempotencyKey: key() }))).toMatchObject({ status: 401 });
    expect(mock.held.get(1).runs).toHaveLength(2);
  });

  it('a request of another authentication generation is not sent at all', async () => {
    const { api, mock } = world();
    const stale = useAuthStore.getState().generation;
    signIn('token-two');
    expect(useAuthStore.getState().generation).toBeGreaterThan(stale);
    expect(await rejects(api.createRun({ request: request(), idempotencyKey: key(), generation: stale }))).toBeInstanceOf(AppError);
    expect(mock.calls).toHaveLength(0);
  });
});
