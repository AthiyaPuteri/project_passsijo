import { describe, expect, it } from 'vitest';
import { CHART_RANGES, DEFAULT_RANGE_ID, MAX_RANGE_DAYS, isDefaultRange, rangeById, rangeFrom, shiftBusinessDate } from './chartRanges.js';

const daysApart = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

describe('the chart ranges', () => {
  it('are the four of the prototype; the default is 1 bln, the only one that needs no date from us', () => {
    expect(CHART_RANGES.map((range) => range.label)).toEqual(['1 bln', '3 bln', '6 bln', '1 thn']);
    expect(rangeById(DEFAULT_RANGE_ID).label).toBe('1 bln');
    expect(rangeById('nope').id).toBe('1m'); // an unknown id is the default, never an unchecked length
    expect(CHART_RANGES.filter(isDefaultRange).map((range) => range.id)).toEqual(['1m']);
    expect(rangeById('1m').days).toBe(30); // the contract's own default is the 30 days up to today
  });

  it('count calendar days with the last day included: the number of days is the distance plus one', () => {
    for (const range of CHART_RANGES) {
      const from = rangeFrom(range, '2026-12-10');
      expect(daysApart(from, '2026-12-10') + 1).toBe(range.days);
    }
    expect(rangeFrom(CHART_RANGES[0], '2026-12-10')).toBe('2026-11-11');
  });

  it('REGRESSION: no range is ever refused by the backend rule (a range 366 or more days apart, i.e. more than 366 days inclusive), on any end day', () => {
    for (const to of ['2026-12-10', '2024-02-29', '2025-03-01', '2026-01-01', '2026-12-31', '2028-02-29']) {
      for (const range of CHART_RANGES) {
        const from = rangeFrom(range, to);
        expect(daysApart(from, to), `${range.label} to ${to}`).toBeLessThan(MAX_RANGE_DAYS); // backend: span >= 366 is refused
        expect(daysApart(from, to) + 1, `${range.label} to ${to}`).toBeLessThanOrEqual(MAX_RANGE_DAYS);
        expect(from <= to).toBe(true);
      }
    }
  });

  it('the longest range is 365 days inclusive: one day inside the limit, so a one-day rollover between two reads can not break it', () => {
    const longest = CHART_RANGES.at(-1);
    expect(longest.days).toBe(365);
    const to = '2026-12-10';
    expect(daysApart(rangeFrom(longest, to), shiftBusinessDate(to, -1)) + 1).toBe(366); // even if the server day moved on by one, still inside
  });

  it('shifts across month, year and leap-day boundaries without a time zone', () => {
    expect(shiftBusinessDate('2026-01-01', 1)).toBe('2025-12-31');
    expect(shiftBusinessDate('2024-03-01', 1)).toBe('2024-02-29');
    expect(shiftBusinessDate('2026-03-01', 0)).toBe('2026-03-01');
    expect(rangeFrom(CHART_RANGES.at(-1), '2024-12-31')).toBe('2024-01-02'); // a leap year: 365 days inclusive ends on 31 Dec, starts on 2 Jan
  });
});
