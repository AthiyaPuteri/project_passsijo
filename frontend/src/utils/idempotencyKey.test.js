import { describe, expect, it, vi } from 'vitest';
import { isIdempotencyKey, newIdempotencyKey } from './idempotencyKey.js';

describe('newIdempotencyKey (Batch 14b): only the cryptographic generator, fail closed otherwise', () => {
  it('gives a lower-case version 4 UUID from crypto.randomUUID, and two keys differ', () => {
    const a = newIdempotencyKey();
    const b = newIdempotencyKey();
    expect(isIdempotencyKey(a)).toBe(true);
    expect(a).not.toBe(b);
  });
  it('uses the generator it is given, once per key', () => {
    const randomUUID = vi.fn(() => '3F2504E0-4F89-41D3-9A0C-0305E82C3301');
    expect(newIdempotencyKey({ randomUUID })).toBe('3f2504e0-4f89-41d3-9a0c-0305e82c3301');
    expect(randomUUID).toHaveBeenCalledTimes(1);
  });
  it.each([undefined, null, {}, { randomUUID: 'x' }, { getRandomValues: () => {} }])('without crypto.randomUUID (%j) it THROWS and makes nothing (no Math.random, no clock, no counter)', (impl) => {
    const random = vi.spyOn(Math, 'random');
    expect(() => newIdempotencyKey(impl === undefined ? null : impl)).toThrow(/SECURE_KEY_UNAVAILABLE/);
    expect(random).not.toHaveBeenCalled();
  });
  it('refuses a generator that does not give a version 4 UUID', () => {
    expect(() => newIdempotencyKey({ randomUUID: () => 'not-a-uuid' })).toThrow(/SECURE_KEY_UNAVAILABLE/);
    expect(() => newIdempotencyKey({ randomUUID: () => '3f2504e0-4f89-11d3-9a0c-0305e82c3301' })).toThrow(/SECURE_KEY_UNAVAILABLE/); // version 1
  });
  it.each([undefined, null, 5, '', 'abc', '3F2504E0-4F89-41D3-9A0C-0305E82C3301', ' 3f2504e0-4f89-41d3-9a0c-0305e82c3301'])('isIdempotencyKey(%j) is false', (value) => {
    expect(isIdempotencyKey(value)).toBe(false);
  });
});
