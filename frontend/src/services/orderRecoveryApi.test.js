// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { setupMockServer } from '../test/mockServer.js';
import { createSubmissionMock } from '../test/submissionMock.js';
import { buildPlaceOrderRequest } from '../utils/placeOrderContract.js';
import { AppError, ERROR_CODES } from './appError.js';
import { createAuthTransport } from './authTransport.js';
import { readAuthSnapshot } from './authTransportSetup.js';
import { createHttpClient } from './httpClient.js';
import { createOrderRecoveryApi } from './orderRecoveryApi.js';
import { createOrderSubmissionApi } from './orderSubmissionApi.js';

/**
 * The recovery READ service (Batch 14c) on the REAL HTTP client and the REAL auth transport, against the isolated MSW mock (src/test/submissionMock.js). The mock follows the OpenAPI (GET /requests/{key}?operation=...,
 * a receipt that belongs to the user who made it, 404 REQUEST_NOT_FOUND = no finished result yet); its read directives are TEST MECHANISMS, not API guarantees.
 */
setupMockServer();

const K1 = '11111111-1111-4111-8111-111111111111';
const request = (over = {}) => buildPlaceOrderRequest({ accountId: 1, paperRunId: 2, instrumentId: 3, side: 'BUY', price: '5500.00', shares: '500', ...over }).request;
const settle = (promise) => promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
const signIn = (token) => useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: token }));

beforeEach(() => {
  resetAuthStoreForTests();
  signIn('token-one');
});
afterEach(() => resetAuthStoreForTests());

function world({ timeoutMs, ...mockOptions } = {}) {
  const mock = createSubmissionMock(mockOptions);
  server.use(...mock.handlers);
  const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1', timeoutMs }), getAuth: readAuthSnapshot });
  const reads = Object.freeze({ get: (path, options = {}) => transport.get(path, { ...options, auth: 'bearer' }) });
  return { mock, send: createOrderSubmissionApi(transport), recovery: createOrderRecoveryApi(reads) };
}
const post = (send, over = {}) => send.placeOrder({ request: request(), idempotencyKey: K1, ...over });
const receipt = (recovery, over = {}) => recovery.getReceipt({ key: K1, request: request(), ...over });

describe('the read that is sent', () => {
  it('is a GET of /requests/{key} with operation=PLACE_ORDER and the Bearer token: no body, no Idempotency-Key, no POST', async () => {
    const { mock, send, recovery } = world();
    await post(send);
    const postsBefore = mock.calls.length;
    await receipt(recovery);
    expect(mock.reads).toHaveLength(1);
    expect(mock.reads[0]).toMatchObject({ kind: 'receipt', key: K1, operation: 'PLACE_ORDER' });
    expect(mock.reads[0].headers.authorization).toBe('Bearer token-one');
    expect(mock.reads[0].headers['idempotency-key']).toBeUndefined();
    expect(mock.calls).toHaveLength(postsBefore); // recovery sent NO order
  });
  it('refuses a key that is not a UUID, or a request that is not a PlaceOrderRequest, before anything is sent; it never makes a key', async () => {
    const { mock, recovery } = world();
    for (const input of [{ key: 'abc', request: request() }, { key: undefined, request: request() }, { key: K1, request: { ...request(), status: 'FILLED' } }, { key: K1, request: null }, undefined]) {
      const result = await settle(recovery.getReceipt(input));
      expect(result.error).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    }
    expect((await settle(recovery.getOrder({ orderId: 0, request: request() }))).error).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect((await settle(recovery.getOrder({ orderId: 5, request: null }))).error).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(mock.reads).toHaveLength(0);
  });
  it('needs a transport with get; the service has no post, put, patch or delete of its own', () => {
    expect(() => createOrderRecoveryApi({})).toThrow(TypeError);
    expect(() => createOrderRecoveryApi(null)).toThrow(TypeError);
    expect(Object.keys(createOrderRecoveryApi({ get: () => {} })).sort()).toEqual(['getOrder', 'getReceipt']);
  });
});

describe('what a receipt can say', () => {
  it('1. COMPLETED with the order: the order as the server stored it', async () => {
    const { send, recovery } = world();
    await post(send);
    const result = await receipt(recovery);
    expect(result).toMatchObject({ outcome: 'COMPLETED', orderId: 1000, order: { orderId: 1000, status: 'PENDING_ACK', reservedCash: '551000.00', quantity: 500 } });
  });
  it('2. a stored REJECTION (409): only its status and code; the message and details are dropped', async () => {
    const { send, recovery } = world({ directive: () => ({ refuse: { status: 409, code: 'INSUFFICIENT_BUYING_POWER' } }) });
    await settle(post(send));
    const result = await receipt(recovery);
    expect(result).toEqual({ outcome: 'REJECTED', httpStatus: 409, code: 'INSUFFICIENT_BUYING_POWER' });
  });
  it('3. still PROCESSING: while the POST has not finished there is no receipt (404 REQUEST_NOT_FOUND); after it finishes the same key answers COMPLETED', async () => {
    const { send, recovery, mock } = world({ directive: () => ({ delayMs: 200 }) });
    const pending = settle(post(send));
    await new Promise((resolve) => setTimeout(resolve, 40));
    const early = await settle(receipt(recovery));
    expect(early.error).toMatchObject({ status: 404, code: 'REQUEST_NOT_FOUND' });
    await pending;
    expect(mock.created).toHaveLength(1);
    expect((await receipt(recovery)).outcome).toBe('COMPLETED');
  });
  it('4. NOT FOUND: a key that was never sent is 404 REQUEST_NOT_FOUND (an AppError, never a result)', async () => {
    const { recovery } = world();
    expect((await settle(receipt(recovery))).error).toMatchObject({ status: 404, code: 'REQUEST_NOT_FOUND', outcomeUncertain: false });
  });
  it('5. a receipt that belongs to ANOTHER user is a 404 as well: it can not be told from "not found", and nothing of it is shown', async () => {
    const { send, recovery } = world();
    await post(send);
    signIn('token-two'); // another session, another user as far as the mock knows
    expect((await settle(receipt(recovery))).error).toMatchObject({ status: 404, code: 'REQUEST_NOT_FOUND' });
  });
  it.each([
    ['6. a receipt for ANOTHER OPERATION', 'wrongOperation'],
    ['   a receipt for ANOTHER KEY', 'wrongKey'],
    ['12. a receipt whose order is not readable', 'badBody'],
    ['7. a receipt whose resource key is not its order', 'badResource'],
    ['   a receipt about ANOTHER order than the one sent', 'otherOrder'],
    ['   a REJECTED receipt that carries a 200', 'status200Rejected'],
  ])('%s is INVALID_RESPONSE, never a result', async (_name, variant) => {
    const { send, recovery } = world({ readDirective: () => ({ receipt: variant }) });
    await post(send);
    expect((await settle(receipt(recovery))).error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
  });
  it('a stored refusal with a code nobody knows is still read (its meaning is the model\'s to judge, not the service\'s)', async () => {
    const { send, recovery } = world({ readDirective: () => ({ receipt: 'storedRefusalUnknown' }) });
    await post(send);
    expect(await receipt(recovery)).toEqual({ outcome: 'REJECTED', httpStatus: 409, code: 'SOMETHING_NEW' });
  });
  it('13. DELAYED VISIBILITY: a receipt that is not visible yet is 404, and visible on a later check', async () => {
    const { send, recovery } = world({ readDirective: (call) => (call.kind === 'receipt' && call.index < 2 ? { hide: true } : undefined) });
    await post(send);
    expect((await settle(receipt(recovery))).error).toMatchObject({ status: 404 });
    expect((await settle(receipt(recovery))).error).toMatchObject({ status: 404 });
    expect((await receipt(recovery)).outcome).toBe('COMPLETED');
  });
});

describe('failures of the check itself', () => {
  it('9. a TIMEOUT of the GET is REQUEST_TIMEOUT (a read is never "uncertain" in the transport sense; the model decides what it means)', async () => {
    const { recovery } = world({ timeoutMs: 40, readDirective: () => ({ delayMs: 300 }) });
    expect((await settle(receipt(recovery))).error).toMatchObject({ code: ERROR_CODES.REQUEST_TIMEOUT });
  });
  it('10. a network failure is NETWORK_ERROR', async () => {
    const { recovery } = world({ readDirective: () => ({ networkError: true }) });
    expect((await settle(receipt(recovery))).error).toMatchObject({ code: ERROR_CODES.NETWORK_ERROR });
  });
  it('11. a 503 with Retry-After keeps the seconds the server gave (only where the server states them)', async () => {
    const { recovery } = world({ readDirective: () => ({ status: 503, retryAfterSeconds: 10 }) });
    expect((await settle(receipt(recovery))).error).toMatchObject({ status: 503, retryAfterSeconds: 10 });
  });
  it('an expired token: the GET is refreshed and replayed ONCE by the transport (a read is safe to replay); without a refresh it comes back as 401 and nothing else is sent', async () => {
    const refreshSession = vi.fn(async () => { useAuthStore.setState({ accessToken: 'token-two' }); });
    const mock = createSubmissionMock({ expiredTokens: new Set(['token-one']) });
    server.use(...mock.handlers);
    const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1' }), getAuth: readAuthSnapshot, refreshSession });
    const recovery = createOrderRecoveryApi(Object.freeze({ get: (path, options = {}) => transport.get(path, { ...options, auth: 'bearer' }) }));
    const result = await settle(receipt(recovery));
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(result.error).toMatchObject({ status: 404, code: 'REQUEST_NOT_FOUND' }); // the replay reached the server (no receipt for this key)
    expect(mock.calls).toHaveLength(0); // and no POST was ever sent
  });
  it('a generation that is no longer current is not sent at all', async () => {
    const { mock, recovery } = world();
    const stale = useAuthStore.getState().generation;
    useAuthStore.getState().clearSession();
    signIn('token-two');
    expect((await settle(receipt(recovery, { generation: stale }))).error).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
    expect(mock.reads).toHaveLength(0);
  });
});

describe('the order a receipt points to', () => {
  it('is read with GET /orders/{id} and must be the order that was sent; its status is as it is now', async () => {
    const { send, recovery } = world({ readDirective: (call) => (call.kind === 'order' ? { order: 'progressed' } : undefined) });
    await post(send);
    const order = await recovery.getOrder({ orderId: 1000, request: request() });
    expect(order).toMatchObject({ orderId: 1000, status: 'WORKING', quantity: 500, limitPrice: '5500.00' });
  });
  it('8. a MISSING order is a 404; an answer about another order, or unreadable, is INVALID_RESPONSE; a different order than the one sent is refused', async () => {
    const { send, recovery } = world({ readDirective: (call) => (call.kind === 'order' ? { order: ['missing', 'other', 'unreadable'][call.index % 3] } : undefined) });
    await post(send);
    expect((await settle(recovery.getOrder({ orderId: 1000, request: request() }))).error).toMatchObject({ status: 404 });
    expect((await settle(recovery.getOrder({ orderId: 1000, request: request() }))).error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    expect((await settle(recovery.getOrder({ orderId: 1000, request: request() }))).error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    const plain = world();
    await post(plain.send);
    const other = await settle(plain.recovery.getOrder({ orderId: 1000, request: request({ shares: '600' }) }));
    expect(other.error).toBeInstanceOf(AppError);
    expect(other.error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
  });
  it('the list is never searched: a recovery makes no request for /orders other than the one order a receipt named', async () => {
    const { send, recovery, mock } = world();
    await post(send);
    await receipt(recovery);
    await recovery.getOrder({ orderId: 1000, request: request() });
    expect(mock.reads.filter((read) => read.kind === 'order').map((read) => read.orderId)).toEqual([1000]);
  });
});
