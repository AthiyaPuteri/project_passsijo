import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
process.env.EXPO_PUBLIC_API_BASE_URL = 'http://api.test';
const { useAuthStore } = await import('../src/store/useAuthStore.js');
const { submitOrder, confirmOutcome, classifySendError } = await import('../src/services/orderSubmission.js');
const { loadPendingOrder } = await import('../src/services/pendingOrderStorage.js');
const { store } = await import('./support/stub-secure-store.mjs');
const { ApiError } = await import('../src/services/apiClient.js');

const realFetch = globalThis.fetch;
const order = {
  accountId: 1,
  paperRunId: 1,
  instrumentId: 1,
  side: 'BUY',
  orderType: 'LIMIT',
  quantity: 800,
  limitPrice: '5425.00',
  timeInForce: 'DAY',
};
const intent = { order, userId: 1, symbol: 'BNSA', name: 'PT Bank', lotSize: 100 };
const respond = (status, body) => new Response(JSON.stringify(body), { status });
let calls;

beforeEach(() => {
  calls = [];
  store.clear();
  useAuthStore.setState({ status: 'signedIn', accessToken: 'tok', user: { userId: 1 } });
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function fakeFetch(handler) {
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init.method, key: init.headers['Idempotency-Key'], body: init.body });
    return handler(String(url), init, calls.length);
  };
}

test('accepted: key saved before sending, sent as header, cleared after', async () => {
  let savedDuringSend = null;
  fakeFetch(async () => {
    savedDuringSend = await loadPendingOrder(1);
    return respond(201, {
      orderId: 991,
      status: 'QUEUED',
      quantity: 800,
      limitPrice: '5425.00',
      reservedCash: '4346510.00',
    });
  });
  const result = await submitOrder(intent);
  assert.equal(result.kind, 'accepted');
  assert.equal(result.order.orderId, 991);
  assert.match(calls[0].key, /^[0-9a-f-]{36}$/);
  assert.equal(savedDuringSend.idempotencyKey, calls[0].key, 'stored before the request went out');
  assert.equal(await loadPendingOrder(1), null);
});

test('timeout: uncertain, same key kept and reused for the same intent', async () => {
  fakeFetch(async () => {
    throw new TypeError('Network request failed');
  });
  const first = await submitOrder(intent);
  assert.equal(first.kind, 'uncertain');
  const keep = (await loadPendingOrder(1)).idempotencyKey;
  fakeFetch(async () => respond(201, { orderId: 5, status: 'PENDING_ACK' }));
  const second = await submitOrder(intent);
  assert.equal(second.kind, 'accepted');
  assert.equal(calls.at(-1).key, keep, 'no new key for the same intent');
});

test('business rejection (409 stored by server) releases the key; next try gets a new one', async () => {
  fakeFetch(async () =>
    respond(409, { error: { code: 'INSUFFICIENT_BUYING_POWER', details: { required: '1.00', available: '0.00' } } }),
  );
  const first = await submitOrder(intent);
  assert.equal(first.kind, 'rejected');
  assert.equal(await loadPendingOrder(1), null);
  const k1 = calls[0].key;
  await submitOrder(intent);
  assert.notEqual(calls[1].key, k1);
});

test('503 / SESSION_REFRESHED are retryable and leave no note; no auto-retry of POST', async () => {
  fakeFetch(async () => respond(503, { error: { code: 'SERVICE_PAUSED' } }));
  const r = await submitOrder(intent);
  assert.equal(r.kind, 'retryable');
  assert.equal(calls.length, 1);
  assert.equal(await loadPendingOrder(1), null, 'nothing was made, so nothing may block the next order');
  assert.equal(classifySendError(new ApiError({ status: 401, code: 'SESSION_REFRESHED' })), 'retryable');
  assert.equal(classifySendError(new ApiError({ status: 500, code: 'INTERNAL' })), 'uncertain');
  assert.equal(classifySendError(new ApiError({ status: 503, code: 'OUTCOME_UNCONFIRMED' })), 'uncertain');
  assert.equal(classifySendError(new ApiError({ status: 503, code: 'UNKNOWN_ERROR' })), 'uncertain', 'not from our server');
  assert.equal(classifySendError(new ApiError({ status: 201, code: 'INVALID_RESPONSE' })), 'uncertain');
  assert.equal(classifySendError(new ApiError({ status: 400, code: 'VALIDATION_FAILED' })), 'rejected');
});

test('POST with expired token refreshes but is not resent', async () => {
  useAuthStore.setState({ accessToken: 'old' });
  const { configureSession } = await import('../src/services/apiClient.js');
  let refreshed = 0;
  configureSession({
    getAccessToken: () => 'old',
    getEpoch: () => 1,
    refreshAccessToken: async () => {
      refreshed += 1;
      return 'new';
    },
    endSession: async () => {},
  });
  fakeFetch(async () => respond(401, { error: { code: 'TOKEN_EXPIRED' } }));
  const r = await submitOrder(intent);
  assert.equal(r.kind, 'retryable');
  assert.equal(r.error.code, 'SESSION_REFRESHED');
  assert.equal(refreshed, 1);
  assert.equal(calls.length, 1, 'POST sent once only');
});

test('confirmOutcome: 404 pending, COMPLETED accepted, REJECTED rejected', async () => {
  const pending = { idempotencyKey: 'k-1', userId: 1, order };
  fakeFetch(async () => respond(404, { error: { code: 'REQUEST_NOT_FOUND' } }));
  assert.equal((await confirmOutcome(pending)).kind, 'pending');
  assert.match(calls[0].url, /\/requests\/k-1\?operation=PLACE_ORDER$/);
  const receipt = { operation: 'PLACE_ORDER', idempotencyKey: 'k-1' };
  fakeFetch(async () =>
    respond(200, { ...receipt, outcome: 'COMPLETED', httpStatus: 201, response: { orderId: 7, status: 'QUEUED' } }),
  );
  assert.deepEqual(await confirmOutcome(pending), { kind: 'accepted', order: { orderId: 7, status: 'QUEUED' } });
  fakeFetch(async () =>
    respond(200, {
      ...receipt,
      outcome: 'REJECTED',
      httpStatus: 409,
      response: { error: { code: 'INSUFFICIENT_BUYING_POWER' } },
    }),
  );
  const rej = await confirmOutcome(pending);
  assert.equal(rej.kind, 'rejected');
  assert.equal(rej.error.code, 'INSUFFICIENT_BUYING_POWER');
});

test('a different intent is blocked while an earlier one is still unknown', async () => {
  fakeFetch(async () => {
    throw new TypeError('offline');
  });
  await submitOrder(intent);
  calls = [];
  fakeFetch(async () => respond(404, { error: { code: 'REQUEST_NOT_FOUND' } }));
  const other = await submitOrder({ ...intent, order: { ...order, quantity: 100 } });
  assert.equal(other.kind, 'blocked');
  assert.ok(
    calls.every((c) => c.method === 'GET'),
    'no new POST while the earlier result is unknown',
  );
});
