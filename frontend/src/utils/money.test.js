import { describe, expect, it } from 'vitest';
import {
  compareMoney,
  formatIDR,
  moneyDirection,
  isCanonicalMoney,
  isPositiveMoney,
  minorToMoney,
  moneyToMinor,
  parseMoneyInput,
} from './money.js';

describe('moneyToMinor / minorToMoney', () => {
  it.each(['0.00', '5000.00', '-12.50', '0.05', '9007199254740993.99', '123456789012345678901234.56'])(
    'round-trips %s without precision loss',
    (value) => {
      expect(minorToMoney(moneyToMinor(value))).toBe(value);
    },
  );

  it('returns BigInt minor units', () => {
    expect(moneyToMinor('5000.00')).toBe(500000n);
    expect(moneyToMinor('-0.01')).toBe(-1n);
  });

  it.each([null, undefined, 0, 5, '5', '5.0', '5.000', '05.00', '+5.00', '1,00', ' 1.00', '1.00 ', '', 'abc', '1e3'])(
    'rejects non-canonical value %j (null is never treated as 0)',
    (value) => {
      expect(() => moneyToMinor(value)).toThrow('INVALID_MONEY');
    },
  );

  it('minorToMoney requires BigInt', () => {
    expect(() => minorToMoney(100)).toThrow('EXPECTED_BIGINT');
    expect(() => minorToMoney(null)).toThrow('EXPECTED_BIGINT');
  });

  it('keeps zero as a valid value', () => {
    expect(isCanonicalMoney('0.00')).toBe(true);
    expect(isCanonicalMoney(null)).toBe(false);
  });
});

describe('formatIDR', () => {
  it.each([
    ['0.00', 'Rp0,00'],
    ['0.05', 'Rp0,05'],
    ['999.00', 'Rp999,00'],
    ['1000.00', 'Rp1.000,00'],
    ['10484250.00', 'Rp10.484.250,00'],
    ['10492500.00', 'Rp10.492.500,00'],
    ['-12.50', '-Rp12,50'],
    ['9007199254740993.99', 'Rp9.007.199.254.740.993,99'],
  ])('formats %s as %s', (value, expected) => {
    expect(formatIDR(value)).toBe(expected);
  });

  it('throws for null instead of showing Rp0,00', () => {
    expect(() => formatIDR(null)).toThrow('INVALID_MONEY');
  });

  it('has no space between the symbol and the amount', () => {
    expect(formatIDR('10492500.00')).not.toMatch(/Rp\s/);
  });

  it('can omit the currency symbol', () => {
    expect(formatIDR('5500.00', { symbol: false })).toBe('5.500,00');
    expect(formatIDR('-150.00', { symbol: false })).toBe('-150,00');
    expect(formatIDR('0.00', { symbol: false })).toBe('0,00');
  });

  it('can prefix "+" to positive values only', () => {
    expect(formatIDR('492500.00', { signed: true })).toBe('+Rp492.500,00');
    expect(formatIDR('150.00', { signed: true, symbol: false })).toBe('+150,00');
    expect(formatIDR('0.00', { signed: true })).toBe('Rp0,00');
    expect(formatIDR('-492500.00', { signed: true })).toBe('-Rp492.500,00');
  });

  it('does not change the source value', () => {
    const value = '10492500.00';
    formatIDR(value, { signed: true });
    expect(value).toBe('10492500.00');
  });
});

describe('isPositiveMoney / compareMoney', () => {
  it('detects positive, zero and negative exactly', () => {
    expect(isPositiveMoney('0.01')).toBe(true);
    expect(isPositiveMoney('0.00')).toBe(false);
    expect(isPositiveMoney('-1.00')).toBe(false);
  });

  it('compares beyond floating-point precision', () => {
    expect(compareMoney('9007199254740993.99', '9007199254740993.98')).toBe(1);
    expect(compareMoney('1.00', '1.00')).toBe(0);
    expect(compareMoney('-1.00', '0.00')).toBe(-1);
    expect(() => compareMoney('1.00', null)).toThrow('INVALID_MONEY');
  });
});

describe('moneyDirection', () => {
  it('classifies positive, negative and exactly zero values', () => {
    expect(moneyDirection('0.01')).toBe('up');
    expect(moneyDirection('-0.01')).toBe('down');
    expect(moneyDirection('0.00')).toBe('flat');
    expect(moneyDirection('-0.00')).toBe('flat');
    expect(moneyDirection('9007199254740993.99')).toBe('up');
  });

  it('throws for anything that is not canonical money (null is not zero)', () => {
    expect(() => moneyDirection(null)).toThrow('INVALID_MONEY');
    expect(() => moneyDirection('1')).toThrow('INVALID_MONEY');
    expect(() => moneyDirection(5)).toThrow('INVALID_MONEY');
  });
});

describe('parseMoneyInput (Indonesian input)', () => {
  it.each([
    ['5000', '5000.00'],
    ['0', '0.00'],
    ['5000,5', '5000.50'],
    ['5000,05', '5000.05'],
    ['0,5', '0.50'],
    ['1.500', '1500.00'],
    ['1.234.567,89', '1234567.89'],
    ['  1.000.000  ', '1000000.00'],
  ])('parses %j as %s', (input, expected) => {
    expect(parseMoneyInput(input)).toEqual({ ok: true, value: expected });
  });

  it.each(['1.5', '1.50', '1.2345', '12.34.567', '1,000.50', '1,234,5', '1,', ',5', '007', '1e3', '5 000', '--5', 'Rp', 'abc', '1.000,123', 'Rp1.500', 'Rp 1.500', 'IDR 1.500', '1.500,50 Rp'])(
    'rejects ambiguous or malformed %j',
    (input) => {
      expect(parseMoneyInput(input)).toEqual({ ok: false, code: 'INVALID_FORMAT' });
    },
  );

  // Contract decided by the user on 14 Dec 2026 (batch-02 doc, "Keputusan parseMoneyInput").
  describe('decided contract examples', () => {
    it.each([
      ['1500', '1500.00'],
      ['15000', '15000.00'],
      ['1.500', '1500.00'],
      ['10.000', '10000.00'],
      ['1.500,50', '1500.50'],
      ['10.000,75', '10000.75'],
      ['1500,50', '1500.50'],
      ['1.000.000,00', '1000000.00'],
    ])('valid %j => %s', (input, expected) => {
      expect(parseMoneyInput(input)).toEqual({ ok: true, value: expected });
    });

    it.each([
      ['1.5', 'ambiguous'],
      ['1,500', 'decimal part longer than 2 digits'],
      ['10..000', 'invalid thousands separator'],
      ['10,00,50', 'more than one decimal separator'],
      ['abc', 'not a number'],
      ['Rp1.500', 'currency symbol is not part of the input format'],
    ])('invalid %j (%s)', (input) => {
      expect(parseMoneyInput(input)).toEqual({ ok: false, code: 'INVALID_FORMAT' });
    });
  });

  it('reports empty input and non-strings without defaulting to zero', () => {
    expect(parseMoneyInput('')).toEqual({ ok: false, code: 'EMPTY' });
    expect(parseMoneyInput('   ')).toEqual({ ok: false, code: 'EMPTY' });
    expect(parseMoneyInput(null)).toEqual({ ok: false, code: 'INVALID_FORMAT' });
    expect(parseMoneyInput(undefined)).toEqual({ ok: false, code: 'INVALID_FORMAT' });
    expect(parseMoneyInput(5000)).toEqual({ ok: false, code: 'INVALID_FORMAT' });
  });

  it('handles negatives only when allowed', () => {
    expect(parseMoneyInput('-5,5')).toEqual({ ok: false, code: 'NEGATIVE_NOT_ALLOWED' });
    expect(parseMoneyInput('-1.000,50', { allowNegative: true })).toEqual({ ok: true, value: '-1000.50' });
    expect(parseMoneyInput('-0', { allowNegative: true })).toEqual({ ok: true, value: '0.00' });
  });

  it('output is always canonical and usable by moneyToMinor', () => {
    const result = parseMoneyInput('12.345.678,9');
    expect(result.ok).toBe(true);
    expect(moneyToMinor(result.value)).toBe(1234567890n);
  });
});
