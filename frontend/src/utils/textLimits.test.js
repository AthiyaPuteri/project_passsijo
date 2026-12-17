import { describe, expect, it } from 'vitest';
import { fitsByteLimit, truncateToByteLimit, utf8ByteLength } from './textLimits.js';

describe('utf8ByteLength', () => {
  it('counts bytes, not characters', () => {
    expect(utf8ByteLength('')).toBe(0);
    expect(utf8ByteLength('abc')).toBe(3);
    expect(utf8ByteLength('é')).toBe(2);
    expect(utf8ByteLength('€')).toBe(3);
    expect(utf8ByteLength('😀')).toBe(4);
    expect(utf8ByteLength('Saham Bank Rakyat — 銀行')).toBe(
      new TextEncoder().encode('Saham Bank Rakyat — 銀行').length,
    );
  });

  it('rejects non-strings', () => {
    expect(() => utf8ByteLength(null)).toThrow(TypeError);
    expect(() => utf8ByteLength(12)).toThrow(TypeError);
  });
});

describe('fitsByteLimit', () => {
  it('uses bytes against the limit', () => {
    expect(fitsByteLimit('abcd', 4)).toBe(true);
    expect(fitsByteLimit('abcde', 4)).toBe(false);
    expect(fitsByteLimit('€€', 6)).toBe(true); // 2 chars, 6 bytes
    expect(fitsByteLimit('€€', 5)).toBe(false);
  });

  it('rejects an invalid limit', () => {
    expect(() => fitsByteLimit('a', -1)).toThrow(RangeError);
    expect(() => fitsByteLimit('a', 1.5)).toThrow(RangeError);
    expect(() => fitsByteLimit('a', undefined)).toThrow(RangeError);
  });
});

describe('truncateToByteLimit', () => {
  it('never splits a code point', () => {
    expect(truncateToByteLimit('a€b', 3)).toBe('a€'.slice(0, 1)); // € needs 3 bytes, only 2 left
    expect(truncateToByteLimit('a€b', 4)).toBe('a€');
    expect(truncateToByteLimit('😀😀', 5)).toBe('😀');
    expect(truncateToByteLimit('abc', 0)).toBe('');
    expect(truncateToByteLimit('abc', 10)).toBe('abc');
  });
});
