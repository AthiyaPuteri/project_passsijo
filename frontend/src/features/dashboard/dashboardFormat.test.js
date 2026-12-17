import { describe, expect, it } from 'vitest';
import { formatIndexChange, formatIndexValue, sharePercent } from './dashboardFormat.js';

describe('dashboard formatting', () => {
  it('writes an index level the Indonesian way, with two decimals and no currency', () => {
    expect(formatIndexValue(1248.37)).toBe('1.248,37');
    expect(formatIndexValue(1260)).toBe('1.260,00');
  });

  it('signs a change, with the real minus sign', () => {
    expect(formatIndexChange(19.85)).toBe('+19,85');
    expect(formatIndexChange(1.62, { percent: true })).toBe('+1,62%');
    expect(formatIndexChange(-3.1)).toBe('\u22123,10');
    expect(formatIndexChange(0)).toBe('0,00');
  });

  it('shares use exact money arithmetic, rounded to a tenth of a percent', () => {
    expect(sharePercent('4992500.00', '10492500.00')).toBe('47,6%');
    expect(sharePercent('5500000.00', '10492500.00')).toBe('52,4%');
    expect(sharePercent('0.00', '100.00')).toBe('0,0%');
    expect(sharePercent('100.00', '100.00')).toBe('100,0%');
  });

  it('has no share when the total is not positive', () => {
    expect(sharePercent('10.00', '0.00')).toBeNull();
  });
});
