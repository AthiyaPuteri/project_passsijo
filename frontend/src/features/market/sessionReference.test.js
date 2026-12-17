import { describe, expect, it } from 'vitest';
import { sessionReference } from './sessionReference.js';

const quote = (over = {}) => ({ lastPrice: '5500.00', observedAt: '2026-12-10T07:05:00Z', isStale: false, ...over });
const bar = (over = {}) => ({ sessionDate: '2026-12-10', open: '5350.00', high: '5525.00', low: '5300.00', close: '5500.00', previousClose: '5350.00', volume: 1248000, isFinal: false, ...over });
const day = '2026-12-10';

describe('what the quote and the latest session say together', () => {
  it('the same trading day: the change is the quote against that bar\'s previous close, exactly', () => {
    const { change, previousClose } = sessionReference(quote(), [bar({ sessionDate: '2026-12-09', previousClose: '5300.00' }), bar()], day);
    expect(change).toEqual({ amount: '150.00', percent: '+2,80%', direction: 'up' });
    expect(previousClose).toBe('5350.00');
  });

  it('negative, zero and fractional changes are exact', () => {
    expect(sessionReference(quote({ lastPrice: '5300.00' }), [bar()], day).change).toEqual({ amount: '-50.00', percent: '\u22120,93%', direction: 'down' });
    expect(sessionReference(quote({ lastPrice: '5350.00' }), [bar()], day).change).toEqual({ amount: '0.00', percent: '0,00%', direction: 'flat' });
    expect(sessionReference(quote({ lastPrice: '5350.01' }), [bar()], day).change.amount).toBe('0.01');
  });

  it('the quote is of another day than the latest bar: no change (days are never mixed)', () => {
    expect(sessionReference(quote({ observedAt: '2026-12-11T07:05:00Z' }), [bar()], '2026-12-11').change).toBeNull();
    expect(sessionReference(quote({ observedAt: '2026-12-09T07:05:00Z' }), [bar()], day).change).toBeNull();
  });

  it('the day is the JAKARTA day: 17:30 UTC is the next day in Jakarta, so it does not match a bar of the UTC day', () => {
    expect(sessionReference(quote({ observedAt: '2026-12-10T17:30:00Z' }), [bar()], day).change).toBeNull();
    expect(sessionReference(quote({ observedAt: '2026-12-10T17:30:00Z' }), [bar({ sessionDate: '2026-12-11' })], '2026-12-11').change).not.toBeNull();
  });

  it('a stale quote gives no change (it would read as a move of today)', () => {
    expect(sessionReference(quote({ isStale: true }), [bar()], day).change).toBeNull();
  });

  it('a missing previous close gives no change; a missing or unpriced bar too; there is never a difference of the two latest closes', () => {
    expect(sessionReference(quote(), [bar({ previousClose: null })], day).change).toBeNull();
    expect(sessionReference(quote(), [], day).change).toBeNull();
    expect(sessionReference(quote(), null, day).change).toBeNull();
    expect(sessionReference(quote(), [bar({ sessionDate: '2026-12-09', close: '5350.00', previousClose: '5300.00' }), bar({ open: null, high: null, low: null, close: null })], day).change).toBeNull();
    expect(sessionReference(null, [bar()], day).change).toBeNull();
  });

  it('a zero previous close gives no change (no division by zero)', () => {
    expect(sessionReference(quote(), [bar({ previousClose: '0.00' })], day).change).toBeNull();
  });

  it('"today" is the latest bar only when it is the server\'s day; it says whether the session still runs', () => {
    expect(sessionReference(quote(), [bar()], day).today).toEqual({ open: '5350.00', high: '5525.00', low: '5300.00', previousClose: '5350.00', lowerLimit: null, upperLimit: null, volume: 1248000, inProgress: true });
    expect(sessionReference(quote(), [bar({ lowerLimit: '5075.00', upperLimit: '5625.00' })], day).today).toMatchObject({ lowerLimit: '5075.00', upperLimit: '5625.00' });
    expect(sessionReference(quote(), [bar({ isFinal: true })], day).today.inProgress).toBe(false);
    expect(sessionReference(quote(), [bar({ sessionDate: '2026-12-09' })], day).today).toBeNull();
  });

  it('a closed market is not stale: the day\'s last price still compares with the day\'s previous close', () => {
    expect(sessionReference(quote({ tradingStatus: 'CLOSED' }), [bar({ isFinal: true })], day).change).not.toBeNull();
  });
});
