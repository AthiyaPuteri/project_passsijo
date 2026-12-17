import { describe, expect, it } from 'vitest';
import { MAX_ORDER_SHARES } from '../features/ticket/ticketModel.js';
import { buildPlaceOrderRequest, fingerprintOf, isPlaceOrderRequest, MAX_WIRE_QUANTITY, PLACE_ORDER_FIELDS } from './placeOrderContract.js';

const input = { accountId: 1, paperRunId: 2, instrumentId: 3, side: 'BUY', price: '5500.00', shares: '500' };
const build = (over = {}) => buildPlaceOrderRequest({ ...input, ...over });

describe('buildPlaceOrderRequest: exactly the PlaceOrderRequest of the OpenAPI (Batch 14b)', () => {
  it('gives the eight fields and no other, with the constants LIMIT and DAY, the price as the canonical text and the quantity as a number of SHARES', () => {
    const result = build();
    expect(result.ok).toBe(true);
    expect(Object.keys(result.request)).toEqual([...PLACE_ORDER_FIELDS]);
    expect(result.request).toEqual({ accountId: 1, paperRunId: 2, instrumentId: 3, side: 'BUY', orderType: 'LIMIT', quantity: 500, limitPrice: '5500.00', timeInForce: 'DAY' });
    expect(typeof result.request.quantity).toBe('number');
    expect(typeof result.request.limitPrice).toBe('string');
    expect(Object.isFrozen(result.request)).toBe(true);
  });
  it('the request can go into JSON exactly (no BigInt, the price keeps its two decimals)', () => {
    expect(JSON.parse(JSON.stringify(build().request))).toEqual(build().request);
    expect(JSON.stringify(build({ price: '0.10' }).request)).toContain('"limitPrice":"0.10"');
  });
  it('ignores every extra input field: nothing but the eight ever reaches the request (no status, no fee)', () => {
    const result = buildPlaceOrderRequest({ ...input, status: 'FILLED', fee: '1.00', estimatedFees: '1.00', reservedCash: '1.00' });
    expect(Object.keys(result.request)).toEqual([...PLACE_ORDER_FIELDS]);
  });
  it.each([['accountId', 0], ['accountId', -1], ['accountId', 1.5], ['accountId', '1'], ['accountId', null], ['accountId', undefined], ['accountId', Number.MAX_SAFE_INTEGER + 1],
    ['paperRunId', null], ['instrumentId', NaN]])('%s = %j is refused (a null account, run or instrument is never a number)', (field, value) => {
    expect(build({ [field]: value })).toMatchObject({ ok: false, field, reason: 'NOT_A_POSITIVE_ID' });
  });
  it.each(['buy', 'HOLD', '', null, undefined, 1])('side %j is refused', (side) => {
    expect(build({ side })).toMatchObject({ ok: false, field: 'side' });
  });
  it.each(['5500', '5500.5', '5.500,00', '-5.00', '0.00', '+5.00', ' 5500.00', '1e3', 5500, null, undefined, '', '99999999999999.00', '05500.00'])('price %j is refused (canonical positive money only, at most 13 digits before the point)', (price) => {
    expect(build({ price })).toMatchObject({ ok: false, field: 'limitPrice' });
  });
  it('accepts the smallest and the largest price the ticket accepts', () => {
    expect(build({ price: '0.01' }).ok).toBe(true);
    expect(build({ price: '9999999999999.00' }).ok).toBe(true);
  });
  it.each(['0', '00', '05', '-1', '1.5', '1e3', ' 5', '5 ', '', null, undefined, 500, 500n, '٣'])('shares %s is refused (digit text of a whole number of at least 1; never a Number or a BigInt in)', (shares) => {
    expect(build({ shares })).toMatchObject({ ok: false, field: 'quantity' });
  });
  it('the quantity limit is the limit of a JSON number, equal to the ticket\'s, and it is NOT claimed to be the server\'s business limit', () => {
    expect(MAX_WIRE_QUANTITY).toBe(MAX_ORDER_SHARES);
    expect(build({ shares: '9007199254740991' })).toMatchObject({ ok: true, request: { quantity: 9007199254740991 } });
    expect(build({ shares: '9007199254740992' })).toMatchObject({ ok: false, field: 'quantity', reason: 'ABOVE_EXACT_JSON_NUMBER' });
    expect(build({ shares: '99999999999999999999' })).toMatchObject({ ok: false, reason: 'ABOVE_EXACT_JSON_NUMBER' });
  });
  it.each([null, undefined, 'x', 5, []])('an input that is not an object (%j) is refused', (value) => {
    expect(buildPlaceOrderRequest(value)).toMatchObject({ ok: false });
  });
});

describe('isPlaceOrderRequest and fingerprintOf', () => {
  const request = build().request;
  it('accepts exactly what buildPlaceOrderRequest makes', () => expect(isPlaceOrderRequest(request)).toBe(true));
  it.each([
    ['a missing field', (r) => Object.fromEntries(Object.entries(r).filter(([field]) => field !== 'side'))],
    ['an extra field', (r) => ({ ...r, status: 'FILLED' })],
    ['another order type', (r) => ({ ...r, orderType: 'MARKET' })],
    ['another time in force', (r) => ({ ...r, timeInForce: 'GTC' })],
    ['a quantity as text', (r) => ({ ...r, quantity: '500' })],
    ['a zero quantity', (r) => ({ ...r, quantity: 0 })],
    ['a fractional quantity', (r) => ({ ...r, quantity: 1.5 })],
    ['a price that is a number', (r) => ({ ...r, limitPrice: 5500 })],
    ['a null instrument', (r) => ({ ...r, instrumentId: null })],
  ])('refuses %s', (_name, change) => expect(isPlaceOrderRequest(change(request))).toBe(false));
  it('refuses what is not a plain object', () => {
    for (const value of [null, undefined, [], 'x', new Map()]) expect(isPlaceOrderRequest(value)).toBe(false);
  });
  it('the fingerprint is the same for the same request whatever the order of the keys, and differs for any change', () => {
    const shuffled = Object.fromEntries(Object.entries(request).reverse());
    expect(fingerprintOf(shuffled)).toBe(fingerprintOf(request));
    for (const [field, value] of [['accountId', 9], ['paperRunId', 9], ['instrumentId', 9], ['side', 'SELL'], ['quantity', 501], ['limitPrice', '5500.01']]) {
      expect(fingerprintOf({ ...request, [field]: value })).not.toBe(fingerprintOf(request));
    }
  });
});
