import { describe, expect, it } from 'vitest';
import { parseRetryAfter } from './retryAfter.js';

// 06 Nov 1994 08:49:37 UTC, the example date of RFC 9110
const DATE_HEADER = 'Sun, 06 Nov 1994 08:49:37 GMT';
const DATE_MS = Date.UTC(1994, 10, 6, 8, 49, 37);

describe('parseRetryAfter: seconds', () => {
  it.each([
    ['120', 120],
    ['0', 0],
    ['2', 2], // DATABASE_BUSY
    ['10', 10], // SERVICE_UNAVAILABLE
    ['  15  ', 15],
    ['0005', 5],
  ])('%j gives %i', (value, expected) => {
    expect(parseRetryAfter(value)).toBe(expected);
  });

  it('does not depend on the clock for seconds', () => {
    expect(parseRetryAfter('30', 0)).toBe(30);
    expect(parseRetryAfter('30', Date.now() + 1e9)).toBe(30);
  });
});

describe('parseRetryAfter: HTTP date', () => {
  it('gives the seconds until a future date', () => {
    expect(parseRetryAfter(DATE_HEADER, DATE_MS - 37_000)).toBe(37);
  });

  it('rounds partial seconds up so the caller never retries too early', () => {
    expect(parseRetryAfter(DATE_HEADER, DATE_MS - 36_500)).toBe(37);
    expect(parseRetryAfter(DATE_HEADER, DATE_MS - 1)).toBe(1);
  });

  it('gives 0 for a date that is now or already past', () => {
    expect(parseRetryAfter(DATE_HEADER, DATE_MS)).toBe(0);
    expect(parseRetryAfter(DATE_HEADER, DATE_MS + 3_600_000)).toBe(0);
  });

  it('accepts a Date as "now"', () => {
    expect(parseRetryAfter(DATE_HEADER, new Date(DATE_MS - 90_000))).toBe(90);
  });

  it('reads the obsolete RFC 850 form with GMT', () => {
    expect(parseRetryAfter('Sunday, 06-Nov-94 08:49:37 GMT', DATE_MS - 60_000)).toBe(60);
  });

  it('is not affected by the time zone of the machine (the date carries GMT)', () => {
    expect(parseRetryAfter('Sun, 06 Nov 1994 08:50:37 GMT', DATE_MS)).toBe(60);
  });
});

describe('parseRetryAfter: a Headers object', () => {
  it('reads the header by name', () => {
    expect(parseRetryAfter(new Headers({ 'Retry-After': '7' }))).toBe(7);
    expect(parseRetryAfter(new Headers({ 'retry-after': DATE_HEADER }), DATE_MS - 5_000)).toBe(5);
  });

  it('returns null when the header is not there', () => {
    expect(parseRetryAfter(new Headers())).toBeNull();
    expect(parseRetryAfter(new Headers({ 'Content-Type': 'text/plain' }))).toBeNull();
  });
});

describe('parseRetryAfter: nothing usable gives null (never throws)', () => {
  it.each([undefined, null, '', '   ', 5, {}, [], true])('missing or not text: %j', (value) => {
    expect(parseRetryAfter(value)).toBeNull();
  });

  it.each([
    'abc',
    '-5',
    '-0',
    '+5',
    '1.5',
    '1e3',
    '0x10',
    '12abc',
    '5 seconds',
    '99999999999999999999999999', // not a safe integer
    '31622401', // more than a year
    '1 2',
  ])('invalid seconds %j', (value) => {
    expect(parseRetryAfter(value)).toBeNull();
  });

  it.each([
    '2026-12-10T07:00:00Z', // ISO is not an HTTP date
    'Sun Nov  6 08:49:37 1994', // asctime has no time zone
    'Sun, 06 Nov 1994 08:49:37 +0700',
    'Sun, 06 Nov 1994 08:49:37 UTC',
    'Sun, 31 Feb 2026 08:49:37 GMT', // no such day
    'Mon, 06 Nov 1994 08:49:37 GMT', // wrong weekday for that date
    'Sun, 06 Nov 1994 25:00:00 GMT',
    'Sun, 6 Nov 1994 08:49:37 GMT', // day must have two digits
    'tomorrow',
    'Sun, 06 Nov 1994',
  ])('invalid date %j', (value) => {
    expect(parseRetryAfter(value, DATE_MS)).toBeNull();
  });

  it('a date more than a year away is treated as invalid', () => {
    expect(parseRetryAfter('Sun, 06 Nov 2033 08:49:37 GMT', DATE_MS)).toBeNull();
  });

  it('a date with an unusable "now" is invalid, not a crash', () => {
    expect(parseRetryAfter(DATE_HEADER, Number.NaN)).toBeNull();
    expect(parseRetryAfter(DATE_HEADER, new Date('nope'))).toBeNull();
  });
});
