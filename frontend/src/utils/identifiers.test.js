import { describe, expect, it } from 'vitest';
import { isValidId, parseRouteId } from './identifiers.js';

describe('parseRouteId', () => {
  it.each([
    ['1', 1],
    ['42', 42],
    ['9007199254740991', Number.MAX_SAFE_INTEGER],
  ])('parses %s', (input, expected) => {
    expect(parseRouteId(input)).toBe(expected);
  });

  it.each([
    '0', '-1', '+1', '01', '1.0', '1e3', ' 1', '1 ', '', 'abc', '0x10',
    '9007199254740992', // first unsafe integer — must not be silently rounded
    '9007199254740993',
    '123456789012345678901234567890',
    null, undefined, 1, {},
  ])('returns null for %j', (input) => {
    expect(parseRouteId(input)).toBeNull();
  });
});

describe('isValidId', () => {
  it('accepts only positive safe integers', () => {
    expect(isValidId(1)).toBe(true);
    expect(isValidId(Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(isValidId(0)).toBe(false);
    expect(isValidId(-1)).toBe(false);
    expect(isValidId(1.5)).toBe(false);
    expect(isValidId(Number.MAX_SAFE_INTEGER + 1)).toBe(false);
    expect(isValidId('1')).toBe(false);
    expect(isValidId(null)).toBe(false);
    expect(isValidId(NaN)).toBe(false);
  });
});
