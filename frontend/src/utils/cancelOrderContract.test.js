// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildCancelRequest, cancelBodyOf, cancelFingerprintOf, cancelPathOf, isCancelRequest } from './cancelOrderContract.js';

const base = { orderId: 1042, accountId: 1, paperRunId: 2, expectedVersion: 4, observedFilledQuantity: 200 };

describe('buildCancelRequest (Batch 15b; OpenAPI POST /orders/{orderId}/cancel)', () => {
  it('builds the intent with the five fields and freezes it', () => {
    const built = buildCancelRequest(base);
    expect(built.ok).toBe(true);
    expect(built.request).toEqual(base);
    expect(Object.isFrozen(built.request)).toBe(true);
    expect(isCancelRequest(built.request)).toBe(true);
  });

  it('expectedVersion is optional in the contract: absent or null gives null (never an invented 0), and the wire body is then {}', () => {
    for (const expectedVersion of [undefined, null]) {
      const built = buildCancelRequest({ ...base, expectedVersion });
      expect(built.ok).toBe(true);
      expect(built.request.expectedVersion).toBeNull();
      expect(cancelBodyOf(built.request)).toEqual({});
    }
  });

  it('version 0 is a real version and is kept (0 is not "missing")', () => {
    const built = buildCancelRequest({ ...base, expectedVersion: 0 });
    expect(built.request.expectedVersion).toBe(0);
    expect(cancelBodyOf(built.request)).toEqual({ expectedVersion: 0 });
  });

  it.each([[-1], [1.5], ['4'], [Number.NaN], [Infinity], [2 ** 53], [true], [{}]])('refuses an expectedVersion of %j', (expectedVersion) => {
    expect(buildCancelRequest({ ...base, expectedVersion })).toEqual({ ok: false, field: 'expectedVersion', reason: 'NOT_A_WHOLE_NUMBER' });
  });

  it.each([[0], [-3], [1.5], ['1042'], [null], [undefined], [2 ** 53]])('refuses an order id of %j', (orderId) => {
    expect(buildCancelRequest({ ...base, orderId })).toEqual({ ok: false, field: 'orderId', reason: 'NOT_A_POSITIVE_ID' });
  });

  it('refuses a missing account or run, and a filled quantity that is not a whole number', () => {
    expect(buildCancelRequest({ ...base, accountId: null }).field).toBe('accountId');
    expect(buildCancelRequest({ ...base, paperRunId: 0 }).field).toBe('paperRunId');
    expect(buildCancelRequest({ ...base, observedFilledQuantity: -1 }).field).toBe('observedFilledQuantity');
    expect(buildCancelRequest({ ...base, observedFilledQuantity: null }).request.observedFilledQuantity).toBeNull();
  });

  it.each([[null], [undefined], ['x'], [[]], [42]])('refuses an input that is %j', (input) => {
    expect(buildCancelRequest(input)).toMatchObject({ ok: false, field: 'input' });
  });
});

describe('the wire form', () => {
  it('only expectedVersion can be on the wire: a request with extra fields is not a cancel request and no field leaks into the body', () => {
    const { request } = buildCancelRequest(base);
    expect(cancelBodyOf(request)).toEqual({ expectedVersion: 4 });
    expect(Object.keys(cancelBodyOf(request))).toEqual(['expectedVersion']);
    expect(isCancelRequest({ ...request, status: 'CANCELED' })).toBe(false);
    expect(isCancelRequest({ ...request, accountId: undefined })).toBe(false);
    expect(isCancelRequest({ orderId: 1 })).toBe(false);
    expect(isCancelRequest(null)).toBe(false);
  });

  it('the body is a NEW object each time: changing it can not change the intent (no body mutation after the intent is made)', () => {
    const { request } = buildCancelRequest(base);
    const body = cancelBodyOf(request);
    body.expectedVersion = 99;
    body.extra = true;
    expect(cancelBodyOf(request)).toEqual({ expectedVersion: 4 });
    expect(request.expectedVersion).toBe(4);
  });

  it('the body is always an object, never absent (CAN-10): "no version" is {}, not nothing', () => {
    const { request } = buildCancelRequest({ ...base, expectedVersion: null });
    expect(cancelBodyOf(request)).toStrictEqual({});
    expect(JSON.stringify(cancelBodyOf(request))).toBe('{}');
  });

  it('the path holds the id only', () => {
    expect(cancelPathOf(1042)).toBe('/orders/1042/cancel');
  });

  it('the fingerprint is about the order and the version; the same text for the same intent, another for another version', () => {
    const a = buildCancelRequest(base).request;
    const b = buildCancelRequest({ ...base, observedFilledQuantity: 300 }).request;
    const c = buildCancelRequest({ ...base, expectedVersion: 5 }).request;
    expect(cancelFingerprintOf(a)).toBe(cancelFingerprintOf(b)); // fills seen are not on the wire
    expect(cancelFingerprintOf(a)).not.toBe(cancelFingerprintOf(c));
  });
});
