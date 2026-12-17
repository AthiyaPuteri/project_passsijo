// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createUnresolvedOrderStore, UNRESOLVED_ORDERS_KEY } from './unresolvedOrderStore.js';

const KEY = '3f0f6d0e-6a55-4b8e-9a55-0c2f6f3f7a11';
const OTHER = '8a1b6d0e-6a55-4b8e-9a55-0c2f6f3f7a22';
const request = (over = {}) => ({ accountId: 1, paperRunId: 2, instrumentId: 3, side: 'BUY', orderType: 'LIMIT', quantity: 500, limitPrice: '5500.00', timeInForce: 'DAY', ...over });
const record = (over = {}) => ({ key: KEY, request: request(), label: 'DEMO-A', userId: 7, ...over });
const memory = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k), map };
};
const place = { userId: 7, accountId: 1, runId: 2 };

describe('the note of an order without an answer', () => {
  it('is found for its own user, account and run only, and is gone once removed', () => {
    const storage = memory();
    const store = createUnresolvedOrderStore(() => storage);
    expect(store.save(record())).toBe(true);
    expect(store.find(place)).toEqual(record());
    expect(store.find({ ...place, accountId: 2 })).toBeNull();
    expect(store.find({ ...place, runId: 3 })).toBeNull();
    store.remove(KEY);
    expect(store.find(place)).toBeNull();
    expect(storage.map.size).toBe(0);
  });
  it('a look by another user removes the notes of everybody else', () => {
    const storage = memory();
    const store = createUnresolvedOrderStore(() => storage);
    store.save(record());
    expect(store.find({ ...place, userId: 8 })).toBeNull();
    expect(store.find(place)).toBeNull();
  });
  it('keeps one note per key and several keys', () => {
    const storage = memory();
    const store = createUnresolvedOrderStore(() => storage);
    store.save(record());
    store.save(record());
    store.save(record({ key: OTHER, request: request({ accountId: 3, paperRunId: 6 }) }));
    expect(JSON.parse(storage.getItem(UNRESOLVED_ORDERS_KEY))).toHaveLength(2);
  });
  it('writes only the four things it needs (nothing else of what it is given)', () => {
    const storage = memory();
    createUnresolvedOrderStore(() => storage).save({ ...record(), accessToken: 'secret-token', email: 'a@example.com' });
    expect(Object.keys(JSON.parse(storage.getItem(UNRESOLVED_ORDERS_KEY))[0]).sort()).toEqual(['key', 'label', 'request', 'userId']);
  });
  it.each([['not JSON', '{'], ['not a list', '{"a":1}'], ['a bad key', JSON.stringify([record({ key: 'x' })])], ['a bad request', JSON.stringify([record({ request: request({ quantity: 0 }) })])], ['no user', JSON.stringify([record({ userId: null })])]])('what can not be read (%s) is ignored, never repaired', (_name, text) => {
    const storage = memory();
    storage.setItem(UNRESOLVED_ORDERS_KEY, text);
    expect(createUnresolvedOrderStore(() => storage).find(place)).toBeNull();
  });
  it('a browser that refuses storage breaks nothing: save answers false', () => {
    const store = createUnresolvedOrderStore(() => { throw new Error('denied'); });
    expect(store.save(record())).toBe(false);
    expect(store.find(place)).toBeNull();
    expect(() => store.remove(KEY)).not.toThrow();
  });
});
