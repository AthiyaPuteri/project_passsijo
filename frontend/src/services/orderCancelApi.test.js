// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { createCancelMock, makeOrder } from '../test/cancelMock.js';
import { setupMockServer } from '../test/mockServer.js';
import { buildCancelRequest } from '../utils/cancelOrderContract.js';
import { newIdempotencyKey } from '../utils/idempotencyKey.js';
import { AppError, ERROR_CODES } from './appError.js';
import { createAuthTransport } from './authTransport.js';
import { readAuthSnapshot } from './authTransportSetup.js';
import { createHttpClient } from './httpClient.js';
import { createOrderCancelApi } from './orderCancelApi.js';

/**
 * The cancel service with the real HTTP client and auth transport against the isolated mock of POST /orders/{id}/cancel (src/test/cancelMock.js: what is OpenAPI, what is backend code and what is a test mechanism is written there).
 * These tests prove what the FRONTEND sends and how it reads what comes back. They do not prove how the real server behaves.
 */
setupMockServer();

const request = (over = {}) => buildCancelRequest({ orderId: 1042, accountId: 1, paperRunId: 2, expectedVersion: 4, observedFilledQuantity: 200, ...over }).request;
const signIn = (token = 'token-one') => useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: token }));

beforeEach(() => {
  resetAuthStoreForTests();
  signIn();
});
afterEach(() => resetAuthStoreForTests());

function world(options = {}) {
  const mock = createCancelMock(options);
  server.use(...mock.handlers);
  const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1' }), getAuth: readAuthSnapshot });
  return { mock, api: createOrderCancelApi(transport), transport };
}
const key = () => newIdempotencyKey();
const rejects = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
};

describe('what is sent (OpenAPI: POST /orders/{orderId}/cancel)', () => {
  it('one POST to the order\'s cancel path, with the Bearer token, the Idempotency-Key header and the body { expectedVersion } only', async () => {
    const { api, mock } = world();
    const k = key();
    const answer = await api.cancelOrder({ request: request(), idempotencyKey: k });
    expect(mock.calls).toHaveLength(1);
    const [call] = mock.calls;
    expect(call).toMatchObject({ orderId: 1042, key: k, body: { expectedVersion: 4 } });
    expect(call.headers.authorization).toBe('Bearer token-one');
    expect(call.headers['idempotency-key']).toBe(k);
    expect(call.headers['content-type']).toMatch(/application\/json/);
    expect(JSON.parse(call.rawBody)).toEqual({ expectedVersion: 4 });
    expect(Object.keys(call.body)).toEqual(['expectedVersion']);
    expect(answer.order).toMatchObject({ orderId: 1042, status: 'CANCELED' });
  });

  it('with no version the body is the JSON object {} (never an absent body: CAN-10), and the order is cancelled all the same', async () => {
    const { api, mock } = world();
    await api.cancelOrder({ request: request({ expectedVersion: null }), idempotencyKey: key() });
    expect(mock.calls[0].rawBody).toBe('{}');
    expect(mock.calls[0].body).toEqual({});
  });

  it('a version 0 is sent as 0', async () => {
    const { api, mock } = world({ orders: [makeOrder({ version: 0, status: 'WORKING' })] });
    await api.cancelOrder({ request: request({ expectedVersion: 0 }), idempotencyKey: key() });
    expect(mock.calls[0].body).toEqual({ expectedVersion: 0 });
  });

  it('nothing is sent for a request that is not a cancel request or a key that is not a UUID (INVALID_REQUEST), and no key is made', async () => {
    const { api, mock } = world();
    for (const bad of [{ orderId: 1042 }, null, { ...request(), status: 'CANCELED' }, undefined]) {
      const error = await rejects(api.cancelOrder({ request: bad, idempotencyKey: key() }));
      expect(error).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    }
    for (const badKey of ['nope', '', undefined, null, '11111111-1111-1111-8111-111111111111']) {
      expect(await rejects(api.cancelOrder({ request: request(), idempotencyKey: badKey }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    }
    expect(mock.calls).toHaveLength(0);
  });

  it('sends with replay "never", the bearer scheme, and no loop: a transport that answers 401 is asked exactly once', async () => {
    const post = vi.fn().mockRejectedValue(new AppError('expired', { status: 401, code: 'TOKEN_EXPIRED' }));
    const api = createOrderCancelApi({ post });
    const error = await rejects(api.cancelOrder({ request: request(), idempotencyKey: key(), generation: 3 }));
    expect(error.status).toBe(401);
    expect(post).toHaveBeenCalledTimes(1);
    const [path, body, options] = post.mock.calls[0];
    expect(path).toBe('/orders/1042/cancel');
    expect(body).toEqual({ expectedVersion: 4 });
    expect(options).toMatchObject({ auth: 'bearer', replay: 'never', generation: 3 });
    expect(Object.keys(options.headers)).toEqual(['Idempotency-Key']);
  });

  it('needs a transport with post', () => {
    expect(() => createOrderCancelApi(null)).toThrow(TypeError);
    expect(() => createOrderCancelApi({ get: () => {} })).toThrow(TypeError);
  });
});

describe('what a 200 must be to be believed', () => {
  it('the replayed answer (same key, same request) is the stored first answer, marked replayed, and the order is cancelled once', async () => {
    const { api, mock } = world();
    const k = key();
    const first = await api.cancelOrder({ request: request(), idempotencyKey: k });
    const second = await api.cancelOrder({ request: request(), idempotencyKey: k });
    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.order).toEqual(first.order);
    expect(mock.held.get(1042).version).toBe(5); // 4 -> CANCELED at 5 once, not twice
  });

  it.each([
    ['unreadable', { unreadable: true }],
    ['an order of another account', { otherOrder: true }],
    ['an order that is not CANCELED', { notCanceled: true }],
    ['an order with fewer fills than the user saw', { fewerFills: true }],
  ])('a 200 with %s is INVALID_RESPONSE with outcomeUncertain (the server may have cancelled the order)', async (_name, plan) => {
    const { api } = world({ directive: () => plan });
    const error = await rejects(api.cancelOrder({ request: request(), idempotencyKey: key() }));
    expect(error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
  });

  it.each([[201], [202], [204]])('a success that is not 200 (%s) is INVALID_RESPONSE, uncertain', async (status) => {
    const post = vi.fn().mockResolvedValue({ status, data: makeOrder({ status: 'CANCELED', version: 5 }), headers: new Headers() });
    const error = await rejects(createOrderCancelApi({ post }).cancelOrder({ request: request(), idempotencyKey: key() }));
    expect(error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true, status });
  });

  it.each([
    ['an array', []],
    ['a string', 'canceled'],
    ['null', null],
    ['an order with a string version', { ...makeOrder({ status: 'CANCELED' }), version: '5' }],
    ['another order id', makeOrder({ orderId: 7, status: 'CANCELED', version: 5 })],
    ['another run', makeOrder({ paperRunId: 3, status: 'CANCELED', version: 5 })],
    ['a version older than the one the user saw', makeOrder({ status: 'CANCELED', version: 3 })],
  ])('a 200 body that is %s is not believed', async (_name, data) => {
    const post = vi.fn().mockResolvedValue({ status: 200, data, headers: new Headers() });
    const error = await rejects(createOrderCancelApi({ post }).cancelOrder({ request: request(), idempotencyKey: key() }));
    expect(error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
  });

  it('a version equal to what the user saw, or a missing version, is not by itself a reason to doubt a CANCELED order of the right identity', async () => {
    const post = vi.fn().mockResolvedValue({ status: 200, data: { ...makeOrder({ status: 'CANCELED', version: 4 }) }, headers: new Headers() });
    expect((await createOrderCancelApi({ post }).cancelOrder({ request: request(), idempotencyKey: key() })).order.version).toBe(4);
    const { version: _omitted, ...noVersion } = makeOrder({ status: 'CANCELED' });
    post.mockResolvedValue({ status: 200, data: noVersion, headers: new Headers() });
    expect((await createOrderCancelApi({ post }).cancelOrder({ request: request(), idempotencyKey: key() })).order.version).toBeNull();
  });

  it('extra fields the contract does not give (a made-up refund, a fee) are dropped, never carried', async () => {
    const post = vi.fn().mockResolvedValue({ status: 200, data: { ...makeOrder({ status: 'CANCELED', version: 5 }), releasedCash: '1652475.00', refund: '1.00' }, headers: new Headers() });
    const { order } = await createOrderCancelApi({ post }).cancelOrder({ request: request(), idempotencyKey: key() });
    expect(order).not.toHaveProperty('releasedCash');
    expect(order).not.toHaveProperty('refund');
  });
});

describe('how a failure reaches the caller (the transport\'s AppError, untouched)', () => {
  it.each([
    [{ refuse: { status: 409, code: 'ORDER_NOT_CANCELABLE' } }, 409, 'ORDER_NOT_CANCELABLE'],
    [{ refuse: { status: 503, code: 'DATABASE_BUSY' } }, 503, 'DATABASE_BUSY'],
  ])('%j', async (plan, status, code) => {
    const { api } = world({ directive: () => plan });
    expect(await rejects(api.cancelOrder({ request: request(), idempotencyKey: key() }))).toMatchObject({ status, code });
  });

  it('a final order gives ORDER_NOT_CANCELABLE and a stale version gives VERSION_CONFLICT (the mock follows the backend order of checks: a finished order is refused before the version is compared)', async () => {
    const { api } = world({ orders: [makeOrder({ status: 'FILLED', filledQuantity: 500, version: 9 })] });
    expect(await rejects(api.cancelOrder({ request: request({ expectedVersion: 1 }), idempotencyKey: key() }))).toMatchObject({ status: 409, code: 'ORDER_NOT_CANCELABLE' });
    const open = world({ orders: [makeOrder({ version: 6 })] });
    expect(await rejects(open.api.cancelOrder({ request: request({ expectedVersion: 4 }), idempotencyKey: key() }))).toMatchObject({ status: 409, code: 'VERSION_CONFLICT' });
    expect(open.mock.held.get(1042).status).toBe('PARTIALLY_FILLED'); // nothing was cancelled
  });

  it('an order of another user is 404 ORDER_NOT_FOUND', async () => {
    const { api } = world({ owner: 'someone-else' });
    expect(await rejects(api.cancelOrder({ request: request(), idempotencyKey: key() }))).toMatchObject({ status: 404, code: 'ORDER_NOT_FOUND' });
  });

  it('a lost connection is NETWORK_ERROR with outcomeUncertain, even though the order WAS cancelled; the service never sends again', async () => {
    const { api, mock } = world({ directive: () => ({ cancelThenNetworkError: true }) });
    const error = await rejects(api.cancelOrder({ request: request(), idempotencyKey: key() }));
    expect(error).toMatchObject({ code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true });
    expect(mock.calls).toHaveLength(1);
    expect(mock.held.get(1042).status).toBe('CANCELED');
  });

  it('a 401 is not replayed: the order is not cancelled and exactly one request was made', async () => {
    const { api, mock } = world({ expiredTokens: new Set(['token-one']) });
    expect(await rejects(api.cancelOrder({ request: request(), idempotencyKey: key() }))).toMatchObject({ status: 401 });
    expect(mock.calls).toHaveLength(0); // refused before the handler: the mock logs only past auth
    expect(mock.held.get(1042).status).toBe('PARTIALLY_FILLED');
  });

  it('a request of another authentication generation is not sent at all', async () => {
    const { api, mock } = world();
    const stale = useAuthStore.getState().generation;
    signIn('token-two'); // a new session: the generation goes up
    expect(useAuthStore.getState().generation).toBeGreaterThan(stale);
    const error = await rejects(api.cancelOrder({ request: request(), idempotencyKey: key(), generation: stale }));
    expect(error).toBeInstanceOf(AppError);
    expect(mock.calls).toHaveLength(0);
  });
});
