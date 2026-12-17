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
import { createOrderCancelRecoveryApi } from './orderCancelRecoveryApi.js';

/**
 * The cancel RECOVERY service (two reads) against the isolated mock (src/test/cancelMock.js). What it proves: which receipts and orders the frontend believes. It does not prove the real server's retention or answers (SUB-02, SUB-18, CAN-06).
 */
setupMockServer();

const request = (over = {}) => buildCancelRequest({ orderId: 1042, accountId: 1, paperRunId: 2, expectedVersion: 4, observedFilledQuantity: 200, ...over }).request;
const signIn = (token = 'token-one') => useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: token }));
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
  const mock = createCancelMock(options);
  server.use(...mock.handlers);
  const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1' }), getAuth: readAuthSnapshot });
  const reads = Object.freeze({ get: (path, opts = {}) => transport.get(path, { ...opts, auth: 'bearer' }) });
  return { mock, post: createOrderCancelApi(transport), recovery: createOrderCancelRecoveryApi(reads) };
}
const cancelOnce = async (w, over = {}) => {
  const key = newIdempotencyKey();
  await w.post.cancelOrder({ request: request(over), idempotencyKey: key });
  return key;
};

describe('getReceipt: GET /requests/{key}?operation=CANCEL_ORDER', () => {
  it('asks with the operation CANCEL_ORDER, the key in the path and the Bearer token, and reads a COMPLETED receipt of THIS order', async () => {
    const w = world();
    const key = await cancelOnce(w);
    const receipt = await w.recovery.getReceipt({ key, request: request() });
    expect(receipt).toMatchObject({ outcome: 'COMPLETED', order: { orderId: 1042, status: 'CANCELED' } });
    const [read] = w.mock.reads;
    expect(read).toMatchObject({ kind: 'receipt', key, operation: 'CANCEL_ORDER' });
    expect(read.headers.authorization).toBe('Bearer token-one');
  });

  it('a stored refusal is REJECTED with its code (the message and details are dropped)', async () => {
    const w = world({ orders: [makeOrder({ version: 6 })] });
    const key = newIdempotencyKey();
    await rejects(w.post.cancelOrder({ request: request({ expectedVersion: 4 }), idempotencyKey: key }));
    expect(await w.recovery.getReceipt({ key, request: request({ expectedVersion: 4 }) })).toEqual({ outcome: 'REJECTED', httpStatus: 409, code: 'VERSION_CONFLICT' });
  });

  it('no receipt yet (404 REQUEST_NOT_FOUND) is the transport\'s 404, not a result', async () => {
    const w = world();
    const error = await rejects(w.recovery.getReceipt({ key: newIdempotencyKey(), request: request() }));
    expect(error).toMatchObject({ status: 404, code: 'REQUEST_NOT_FOUND' });
  });

  it('a receipt that is hidden from the user (another user\'s key) looks the same as none: 404', async () => {
    const w = world();
    const key = await cancelOnce(w);
    resetAuthStoreForTests();
    signIn('token-other');
    expect(await rejects(w.recovery.getReceipt({ key, request: request() }))).toMatchObject({ status: 404, code: 'REQUEST_NOT_FOUND' });
  });

  it.each([
    ['wrongOperation'], ['wrongKey'], ['badBody'], ['badResource'], ['otherOrder'], ['notCanceled'], ['status200Rejected'], ['unknownOutcome'],
  ])('a receipt that is %s is INVALID_RESPONSE (it is never believed)', async (variant) => {
    const w = world({ readDirective: ({ kind }) => (kind === 'receipt' ? { receipt: variant } : undefined) });
    const key = await cancelOnce(w);
    const error = await rejects(w.recovery.getReceipt({ key, request: request() }));
    expect(error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
  });

  it('a stored refusal with a code nobody knows is read as a refusal (the SERVICE only checks its shape); the MODEL then keeps it uncertain', async () => {
    const w = world({ readDirective: ({ kind }) => (kind === 'receipt' ? { receipt: 'storedRefusalUnknown' } : undefined) });
    const key = await cancelOnce(w);
    expect(await w.recovery.getReceipt({ key, request: request() })).toEqual({ outcome: 'REJECTED', httpStatus: 409, code: 'SOMETHING_NEW' });
  });

  it('a receipt for a PLACE_ORDER with the same key is not a cancel receipt (the operation is part of the identity)', async () => {
    const w = world();
    const key = await cancelOnce(w);
    const read = vi.fn().mockResolvedValue({ data: { operation: 'PLACE_ORDER', idempotencyKey: key, outcome: 'COMPLETED', httpStatus: 201, response: makeOrder({ status: 'CANCELED' }), resourceKey: '1042' } });
    expect(await rejects(createOrderCancelRecoveryApi({ get: read }).getReceipt({ key, request: request() }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    expect(read.mock.calls[0][1].query).toEqual({ operation: 'CANCEL_ORDER' });
    expect(w.mock.calls).toHaveLength(1); // the recovery sent nothing
  });

  it('refuses before any read: a key that is not a UUID, or a request that is not a cancel request', async () => {
    const w = world();
    expect(await rejects(w.recovery.getReceipt({ key: 'nope', request: request() }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(await rejects(w.recovery.getReceipt({ key: newIdempotencyKey(), request: { orderId: 1 } }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(w.mock.reads).toHaveLength(0);
  });

  it('a timeout or a lost connection is the transport\'s error, passed on', async () => {
    const w = world({ readDirective: () => ({ networkError: true }) });
    expect(await rejects(w.recovery.getReceipt({ key: newIdempotencyKey(), request: request() }))).toMatchObject({ code: ERROR_CODES.NETWORK_ERROR });
  });
});

describe('getOrder: GET /orders/{orderId}', () => {
  it('reads the order as it is now (through the existing order service)', async () => {
    const w = world();
    expect(await w.recovery.getOrder({ request: request() })).toMatchObject({ orderId: 1042, status: 'PARTIALLY_FILLED', version: 4 });
    expect(w.mock.reads.at(-1)).toMatchObject({ kind: 'order', orderId: 1042 });
  });

  it('an answer about another order, or another account or run, is INVALID_RESPONSE; a missing order is 404', async () => {
    const other = world({ readDirective: ({ kind }) => (kind === 'order' ? { order: 'other' } : undefined) });
    expect(await rejects(other.recovery.getOrder({ request: request() }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    const run = world({ orders: [makeOrder({ paperRunId: 3 })] });
    expect(await rejects(run.recovery.getOrder({ request: request() }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    const missing = world({ readDirective: ({ kind }) => (kind === 'order' ? { order: 'missing' } : undefined) });
    expect(await rejects(missing.recovery.getOrder({ request: request() }))).toMatchObject({ status: 404 });
  });

  it('a request that is not a cancel request is refused before any read', async () => {
    const w = world();
    expect(await rejects(w.recovery.getOrder({ request: null }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(w.mock.reads).toHaveLength(0);
  });
});

describe('the recovery service sends nothing', () => {
  it('has only the two reads; building it needs a read transport', async () => {
    const w = world();
    expect(Object.keys(w.recovery).sort()).toEqual(['getOrder', 'getReceipt']);
    expect(() => createOrderCancelRecoveryApi(null)).toThrow(TypeError);
    expect(() => createOrderCancelRecoveryApi({ post: () => {} })).toThrow(TypeError);
  });

  it('pins the authentication generation on its reads when it is given one', async () => {
    const get = vi.fn().mockRejectedValue(new AppError('x', { status: 404, code: 'REQUEST_NOT_FOUND' }));
    const recovery = createOrderCancelRecoveryApi({ get });
    await rejects(recovery.getReceipt({ key: newIdempotencyKey(), request: request(), generation: 7 }));
    expect(get.mock.calls[0][1]).toMatchObject({ generation: 7, query: { operation: 'CANCEL_ORDER' } });
  });
});
