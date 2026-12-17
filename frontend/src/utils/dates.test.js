import { describe, expect, it } from 'vitest';
import {
  formatBusinessDate,
  formatInstant,
  formatTime,
  isSameJakartaDay,
  isValidBusinessDate,
  parseUtcInstant,
} from './dates.js';

describe('parseUtcInstant', () => {
  it('parses strict UTC instants', () => {
    expect(parseUtcInstant('2026-12-14T08:30:00Z')?.toISOString()).toBe('2026-12-14T08:30:00.000Z');
    expect(parseUtcInstant('2026-12-14T08:30:00.123Z')?.toISOString()).toBe('2026-12-14T08:30:00.123Z');
    expect(parseUtcInstant('2028-02-29T00:00:00Z')).not.toBeNull();
  });

  it.each([
    '2026-12-14T08:30:00', // no Z
    '2026-12-14T08:30:00+07:00',
    '2026-12-14',
    '2026-02-30T00:00:00Z',
    '2027-02-29T00:00:00Z',
    '2026-13-01T00:00:00Z',
    '2026-12-14T24:00:00Z',
    '2026-12-14T08:60:00Z',
    '',
    null,
    undefined,
    1765700000000,
  ])('returns null for %j', (value) => {
    expect(parseUtcInstant(value)).toBeNull();
  });
});

describe('formatInstant (Asia/Jakarta)', () => {
  it('shifts UTC to WIB (+7)', () => {
    expect(formatInstant('2026-12-14T08:30:00Z')).toBe('14 Des 2026, 15.30 WIB');
  });

  it('rolls over to the next calendar day in Jakarta', () => {
    expect(formatInstant('2026-12-31T20:00:00Z')).toBe('1 Jan 2027, 03.00 WIB');
  });

  it('keeps midnight as 00.00, not 24.00', () => {
    expect(formatInstant('2026-12-14T17:00:00Z')).toBe('15 Des 2026, 00.00 WIB');
  });

  it('can include seconds', () => {
    expect(formatInstant('2026-12-14T08:30:45Z', { withSeconds: true })).toBe('14 Des 2026, 15.30.45 WIB');
  });

  it('does not depend on the machine timezone', () => {
    // Same instant must give the same text regardless of TZ env; verified by explicit zone.
    expect(formatInstant('2026-06-15T00:00:00Z')).toBe('15 Jun 2026, 07.00 WIB');
  });

  it('keeps null/undefined as null (unknown is not epoch)', () => {
    expect(formatInstant(null)).toBeNull();
    expect(formatInstant(undefined)).toBeNull();
  });

  it('throws on malformed values instead of showing a wrong time', () => {
    expect(() => formatInstant('2026-12-14T08:30:00')).toThrow('INVALID_INSTANT');
    expect(() => formatInstant('')).toThrow('INVALID_INSTANT');
    expect(() => formatInstant(0)).toThrow('INVALID_INSTANT');
  });
});

describe('formatTime', () => {
  it('formats only the Jakarta clock time with a dot', () => {
    expect(formatTime('2026-12-10T07:05:00Z')).toBe('14.05 WIB');
    expect(formatTime('2026-12-14T17:00:00Z')).toBe('00.00 WIB');
    expect(formatTime('2026-12-14T08:30:45Z', { withSeconds: true })).toBe('15.30.45 WIB');
  });

  it('never uses a colon as the separator', () => {
    expect(formatTime('2026-12-10T07:06:00Z')).not.toContain(':');
    expect(formatInstant('2026-12-10T07:06:00Z')).toBe('10 Des 2026, 14.06 WIB');
  });

  it('keeps null as null and throws for malformed values', () => {
    expect(formatTime(null)).toBeNull();
    expect(formatTime(undefined)).toBeNull();
    expect(() => formatTime('2026-12-14T08:30:00')).toThrow('INVALID_INSTANT');
  });
});

describe('isSameJakartaDay', () => {
  it('is true for two instants on the same Jakarta day', () => {
    expect(isSameJakartaDay('2026-12-10T00:00:00Z', '2026-12-10T16:59:59Z')).toBe(true); // 07.00 and 23.59 WIB
  });

  it('uses the Jakarta calendar, not the UTC calendar', () => {
    // 23.59 WIB on 10 Dec and 00.01 WIB on 11 Dec are 2 minutes apart but on different Jakarta days,
    // even though both are 10 Dec in UTC.
    expect(isSameJakartaDay('2026-12-10T16:59:00Z', '2026-12-10T17:01:00Z')).toBe(false);
    // 03.00 WIB on 11 Dec is 20.00 UTC on 10 Dec: same Jakarta day as 08.00 WIB on 11 Dec (01.00 UTC).
    expect(isSameJakartaDay('2026-12-10T20:00:00Z', '2026-12-11T01:00:00Z')).toBe(true);
  });

  it('is false for another day, a future day, and across a year boundary', () => {
    expect(isSameJakartaDay('2026-12-09T07:00:00Z', '2026-12-10T07:00:00Z')).toBe(false);
    expect(isSameJakartaDay('2026-12-11T07:00:00Z', '2026-12-10T07:00:00Z')).toBe(false);
    expect(isSameJakartaDay('2026-12-31T16:00:00Z', '2026-12-31T18:00:00Z')).toBe(false); // 23.00 WIB vs 01.00 WIB next year
  });

  it('accepts Date objects as well as strings', () => {
    expect(isSameJakartaDay('2026-12-10T07:00:00Z', new Date('2026-12-10T09:00:00Z'))).toBe(true);
    expect(isSameJakartaDay(new Date('2026-12-10T07:00:00Z'), new Date('2026-12-11T09:00:00Z'))).toBe(false);
  });

  it('throws INVALID_INSTANT instead of guessing', () => {
    expect(() => isSameJakartaDay('2026-12-10', '2026-12-10T07:00:00Z')).toThrow('INVALID_INSTANT');
    expect(() => isSameJakartaDay('2026-12-10T07:00:00Z', null)).toThrow('INVALID_INSTANT');
    expect(() => isSameJakartaDay(new Date('nope'), '2026-12-10T07:00:00Z')).toThrow('INVALID_INSTANT');
  });
});

describe('business dates', () => {
  it('validates real calendar dates, not just the pattern', () => {
    expect(isValidBusinessDate('2026-12-14')).toBe(true);
    expect(isValidBusinessDate('2028-02-29')).toBe(true);
    expect(isValidBusinessDate('2027-02-29')).toBe(false);
    expect(isValidBusinessDate('2026-02-30')).toBe(false);
    expect(isValidBusinessDate('2026-00-10')).toBe(false);
    expect(isValidBusinessDate('2026-13-10')).toBe(false);
    expect(isValidBusinessDate('2026-12-00')).toBe(false);
    expect(isValidBusinessDate('2026-1-5')).toBe(false);
    expect(isValidBusinessDate('2026-12-14T00:00:00Z')).toBe(false);
    expect(isValidBusinessDate(null)).toBe(false);
  });

  it('formats without any timezone shift', () => {
    expect(formatBusinessDate('2026-12-14')).toBe('14 Des 2026');
    expect(formatBusinessDate('2027-01-01')).toBe('1 Jan 2027');
    expect(formatBusinessDate('2027-12-31')).toBe('31 Des 2027');
  });

  it('keeps null as null and throws on invalid values', () => {
    expect(formatBusinessDate(null)).toBeNull();
    expect(formatBusinessDate(undefined)).toBeNull();
    expect(() => formatBusinessDate('2026-02-30')).toThrow('INVALID_BUSINESS_DATE');
    expect(() => formatBusinessDate('14-12-2026')).toThrow('INVALID_BUSINESS_DATE');
  });
});
