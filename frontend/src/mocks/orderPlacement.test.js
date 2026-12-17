// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { createHttpClient } from '../services/httpClient.js';
import { normalizeOrderEstimate, normalizePlacedOrder } from '../utils/orderContract.js';
import { setupMockServer } from '../test/mockServer.js';
import { resetOrderPlacement } from './orderPlacement.js';

/** The demo's own placement: the same answers and codes as the contract, held in memory. It says nothing about the real server. */
setupMockServer();
const client = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
const K1 = '11111111-1111-4111-8111-111111111111';
const K2 = '22222222-2222-4222-8222-222222222222';
const order = (over = {}) => ({ accountId: 1, paperRunId: 2, instrumentId: 1, side: 'BUY', orderType: 'LIMIT', quantity: 500, limitPrice: '5500.00', timeInForce: 'DAY', ...over });
const place = (body = order(), key = K1) => client.post('/orders', body, { headers: { 'Idempotency-Key': key } });
const estimate = ({ accountId, paperRunId, instrumentId, side, quantity, limitPrice } = order()) => client.get('/orders/estimate', { query: { accountId, paperRunId, instrumentId, side, quantity, limitPrice } });
const fail = (promise) => promise.then(() => { throw new Error('expected a failure'); }, (error) => error);
const cash = async () => (await client.get('/accounts/1/cash', { query: { paperRunId: 2 } })).data;
beforeEach(resetOrderPlacement);

describe('the estimate', () => {
  it('follows the contract and holds nothing', async () => {
    const { data } = await estimate();
    expect(normalizeOrderEstimate(data)).toMatchObject({ grossValue: '2750000.00', estimatedFees: '4125.00', estimatedTotal: '2754125.00', priceStep: '25.00', lowerLimit: '5075.00', upperLimit: '5625.00' });
    expect((await cash()).buyingPower).toBe('3427155.50');
  });
  it.each([
    [{ quantity: 550 }, 400, 'INVALID_LOT_MULTIPLE'], [{ limitPrice: '5510.00' }, 400, 'INVALID_PRICE_STEP'], [{ limitPrice: '5650.00' }, 400, 'PRICE_OUTSIDE_LIMIT'],
    [{ quantity: 700 }, 409, 'INSUFFICIENT_BUYING_POWER'], [{ side: 'SELL', quantity: 800 }, 409, 'INSUFFICIENT_SHARES'], [{ paperRunId: 1 }, 409, 'PAPER_RUN_CLOSED'],
    [{ instrumentId: 99 }, 404, 'INSTRUMENT_NOT_FOUND'], [{ accountId: 9 }, 404, 'ACCOUNT_NOT_FOUND'], [{ paperRunId: 99 }, 404, 'PAPER_RUN_NOT_FOUND'],
  ])('%j is refused by the estimate and by the placement alike: %i %s', async (over, status, code) => {
    for (const error of [await fail(estimate(order(over))), await fail(place(order(over)))]) {
      expect(error.status).toBe(status);
      expect(error.details.fieldErrors[0]?.issue ?? error.code).toBe(code);
    }
  });
});

describe('the placement', () => {
  it('makes an order that the list and the detail show, and holds its cash', async () => {
    const answer = await place();
    expect(answer.status).toBe(201);
    const made = normalizePlacedOrder(answer.data);
    expect(made).toMatchObject({ orderId: 1001, status: 'PENDING_ACK', reservedCash: '2754125.00', estimatedFees: '4125.00' });
    expect((await client.get('/orders/1001')).data).toMatchObject({ orderId: 1001, status: 'PENDING_ACK' });
    expect((await client.get('/orders', { query: { accountId: 1, paperRunId: 2 } })).data.data[0].orderId).toBe(1001); // newest first
    expect((await cash()).buyingPower).toBe('673030.50');
  });
  it('SELL holds shares', async () => {
    await place(order({ side: 'SELL', quantity: 200 }));
    expect((await client.get('/accounts/1/positions', { query: { paperRunId: 2 } })).data.data.find((p) => p.instrumentId === 1).sellableQuantity).toBe(500);
  });
  it('the same key makes one order; with another order it is refused; another key makes another order', async () => {
    const first = await place();
    expect((await place()).data.orderId).toBe(first.data.orderId);
    expect((await fail(place(order({ quantity: 100 })))).code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect((await place(order({ quantity: 100 }), K2)).data.orderId).toBe(1002);
    expect((await fail(client.post('/orders', order()))).code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });
  it('the outcome of a key: 404 before, the order after, the refusal when it was refused for good', async () => {
    const receipt = (key) => client.get(`/requests/${key}`, { query: { operation: 'PLACE_ORDER' } });
    expect((await fail(receipt(K1))).code).toBe('REQUEST_NOT_FOUND');
    await place();
    expect((await receipt(K1)).data).toMatchObject({ outcome: 'COMPLETED', httpStatus: 201, resourceKey: '1001' });
    await fail(place(order({ quantity: 700 }), K2));
    expect((await receipt(K2)).data).toMatchObject({ outcome: 'REJECTED', httpStatus: 409 });
  });
});
