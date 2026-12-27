import { describe, expect, it } from 'vitest';
import { computeLevelChange, computePriceChange, formatPercent, isPriceOld } from './priceChange.js';

describe('isPriceOld', () => {
  it('an old price is only called old while the market is not closed', () => {
    expect(['TRADING', 'HALTED', null].map((tradingStatus) => isPriceOld({ isStale: true, tradingStatus }))).toEqual([true, true, true]);
    expect(isPriceOld({ isStale: true, tradingStatus: 'CLOSED' })).toBe(false);
    expect([{ isStale: false, tradingStatus: 'TRADING' }, null].map(isPriceOld)).toEqual([false, false]);
  });
});

describe('formatPercent', () => {
  it('writes the percentage of the server the way the app writes a change', () => {
    expect(['4.94', '-0.50', '0.00'].map(formatPercent)).toEqual(['+4,94%', '−0,50%', '0,00%']);
  });
});

describe('computePriceChange', () => {
  it('exact amount and percent, half away from zero at two decimals', () => {
    expect(computePriceChange('5500.00', '5350.00')).toEqual({ amount: '150.00', percent: '+2,80%', direction: 'up' });
    expect(computePriceChange('1250.00', '1265.00')).toEqual({ amount: '-15.00', percent: '\u22121,19%', direction: 'down' });
    expect(computePriceChange('3120.00', '3100.00')).toMatchObject({ amount: '20.00', percent: '+0,65%' });
    expect(computePriceChange('760.00', '750.00')).toMatchObject({ percent: '+1,33%' });
    expect(computePriceChange('900.00', '900.00')).toEqual({ amount: '0.00', percent: '0,00%', direction: 'flat' });
  });

  it('a sub-rupiah change keeps its sign and zero padding', () => {
    expect(computePriceChange('100.05', '100.00')).toMatchObject({ amount: '0.05', percent: '+0,05%' });
    expect(computePriceChange('99.95', '100.00')).toMatchObject({ amount: '-0.05', percent: '\u22120,05%' });
  });

  it.each([
    ['no previous', ['5500.00', null]],
    ['no last', [null, '5350.00']],
    ['previous is zero', ['5500.00', '0.00']],
    ['not money', ['abc', '5350.00']],
    ['a number', [5500, 5350]],
  ])('%s: nothing is computed', (_name, [last, previous]) => {
    expect(computePriceChange(last, previous)).toBeNull();
  });
});

describe('computeLevelChange', () => {
  it('levels with four decimals', () => {
    expect(computeLevelChange('1248.3700', '1228.5200')).toEqual({ change: 19.85, percent: '+1,62%', direction: 'up' });
    expect(computeLevelChange('842.1000', '845.0600')).toEqual({ change: -2.96, percent: '\u22120,35%', direction: 'down' });
    expect(computeLevelChange('1105.6400', '1095.9900')).toMatchObject({ change: 9.65, percent: '+0,88%' });
  });

  it('nothing for a missing, zero or malformed level', () => {
    expect(computeLevelChange(null, '1.0')).toBeNull();
    expect(computeLevelChange('1.0', '0')).toBeNull();
    expect(computeLevelChange('x', '1.0')).toBeNull();
  });
});
