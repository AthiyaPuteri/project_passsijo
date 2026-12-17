import { describe, expect, it } from 'vitest';
import { formatFilledOf, formatOrderNumber, formatQuantity, formatQuantityLong, remainingQuantity } from './orderFormat.js';

describe('order formatting', () => {
  it('the order number has at least four digits, as in the prototype; a larger one is not cut', () => {
    expect(formatOrderNumber(987)).toBe('0987');
    expect(formatOrderNumber(1042)).toBe('1042');
    expect(formatOrderNumber(123456)).toBe('123456');
    expect(formatOrderNumber(9007199254740991)).toBe('9007199254740991');
  });

  it.each([0, -1, 1.5, '12', null, undefined, Number.NaN, 2 ** 60])('the order number of %j is empty (never a made-up number)', (id) => expect(formatOrderNumber(id)).toBe(''));

  it('shares in lots when they divide, else in shares (never a rounded lot)', () => {
    expect(formatQuantity(500, 100)).toBe('5 lot');
    expect(formatQuantity(100, 100)).toBe('1 lot');
    expect(formatQuantity(150, 100)).toBe('150 lembar');
    expect(formatQuantity(500, null)).toBe('500 lembar');
    expect(formatQuantity(1_000_000, 100)).toBe('10.000 lot');
    expect(formatQuantity(0, 100)).toBe('0 lot');
  });

  it.each([[-1, 100], [1.5, 100], ['5', 100], [null, 100], [Number.NaN, 100]])('a quantity of %j is not formatted', (shares, lot) => expect(formatQuantity(shares, lot)).toBeNull());

  it('a lot size that is not a positive whole number is ignored', () => {
    for (const lot of [0, -100, 1.5, '100', undefined]) expect(formatQuantity(500, lot)).toBe('500 lembar');
  });

  it('long form: "5 lot (500 lembar)"; in shares it stays as it is', () => {
    expect(formatQuantityLong(500, 100)).toBe('5 lot (500 lembar)');
    expect(formatQuantityLong(150, 100)).toBe('150 lembar');
    expect(formatQuantityLong(-1, 100)).toBeNull();
  });

  it('filled of ordered', () => {
    expect(formatFilledOf(200, 500, 100)).toBe('2 dari 5 lot');
    expect(formatFilledOf(0, 200, 100)).toBe('0 dari 2 lot');
    expect(formatFilledOf(150, 500, 100)).toBe('150 dari 500 lembar');
    expect(formatFilledOf(200, 500, null)).toBe('200 dari 500 lembar');
  });

  it('filled above ordered, or numbers that are not quantities, are not formatted (they would be wrong)', () => {
    expect(formatFilledOf(600, 500, 100)).toBeNull();
    expect(formatFilledOf(-1, 500, 100)).toBeNull();
    expect(formatFilledOf(null, 500, 100)).toBeNull();
    expect(formatFilledOf(1.5, 500, 100)).toBeNull();
  });

  it('the remaining quantity is ordered minus filled, and null when that can not be right', () => {
    expect(remainingQuantity(200, 500)).toBe(300);
    expect(remainingQuantity(500, 500)).toBe(0);
    expect(remainingQuantity(0, 500)).toBe(500);
    expect(remainingQuantity(600, 500)).toBeNull();
    expect(remainingQuantity(-1, 500)).toBeNull();
    expect(remainingQuantity(undefined, 500)).toBeNull();
  });
});
