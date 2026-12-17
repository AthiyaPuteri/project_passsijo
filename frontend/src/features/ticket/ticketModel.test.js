// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MAX_ORDER_SHARES, ORDER_TYPE, TIME_IN_FORCE, VERIFIED, evaluateTicket, groupDigits, parseLimitPrice, parseLots, sharesOf, tradabilityOf } from './ticketModel.js';

/**
 * Batch 13b: the pure rules of the order ticket, tested against what the API contract states (PlaceOrderRequest, Instrument, Quote, CashView, PositionView). node evidence: no DOM, no network.
 */
const ACTIVE = { status: 'ACTIVE', lotSize: 100 };
const TRADING = { tradingStatus: 'TRADING' };
const base = { side: 'BUY', priceText: '5.500', lotsText: '5', instrument: ACTIVE, quote: TRADING, fundsKnown: true, workspaceKnown: true };

describe('the order the contract admits', () => {
  it('is a LIMIT order for the DAY (PlaceOrderRequest: both are constants)', () => {
    expect(ORDER_TYPE).toBe('LIMIT');
    expect(TIME_IN_FORCE).toBe('DAY');
  });
  it('has facts not yet in the contract recorded as NOT verified: price rules (TKT-01), pre-submission estimates (TKT-02), the review stage (13c)', () => {
    expect(VERIFIED).toEqual({ priceRules: false, estimates: false, reviewStage: false });
    expect(Object.isFrozen(VERIFIED)).toBe(true);
  });
});

describe('quantity: lots typed, shares sent (TKT-03)', () => {
  it.each([['1', '1'], ['5', '5'], ['250', '250'], ['999999999', '999999999']])('"%s" is valid, canonical "%s"', (text, lots) => {
    expect(parseLots(text)).toEqual({ state: 'valid', lots });
  });
  it('empty is "empty", not zero', () => expect(parseLots('')).toEqual({ state: 'empty' }));
  it.each(['1.5', '1,5', '0,5', '2.0'])('"%s" is refused (no fraction, never truncated to a whole number)', (text) => {
    const result = parseLots(text);
    expect(result.state).toBe('invalid');
    expect(result.error).toMatch(/bilangan bulat/);
  });
  it.each(['0', '00', '-1', '+1', ' 5', '5 ', '1e3', '٣', 'abc', '0x10', '05', '1000000000', 'Infinity', 'NaN'])('"%s" is refused and never repaired', (text) => {
    expect(parseLots(text).state).toBe('invalid');
  });
  it('shares are lots times the instrument\'s OWN lot size, exactly (BigInt): 5 lots of 100 = 500; of 1 = 5; of 25 = 125', () => {
    expect(sharesOf('5', 100)).toBe('500');
    expect(sharesOf('5', 1)).toBe('5');
    expect(sharesOf('5', 25)).toBe('125');
  });
  it('is exact beyond the float range (no float conversion): 999999999 lots of 9007199254740991 shares', () => {
    expect(sharesOf('999999999', 9007199254740991)).toBe('9007199245733791745259009');
  });
  it('no lot size, no conversion: null (nothing is assumed, 100 is never a default)', () => {
    expect(sharesOf('5', null)).toBeNull();
    expect(sharesOf('5', undefined)).toBeNull();
    expect(sharesOf('5', 0)).toBeNull();
    expect(sharesOf('5', 1.5)).toBeNull();
    expect(evaluateTicket({ ...base, instrument: { status: 'ACTIVE', lotSize: null } }).shares).toBeNull();
  });
  it('groups digits as text only', () => {
    expect(groupDigits('1000000')).toBe('1.000.000');
    expect(groupDigits('500')).toBe('500');
  });
});

describe('limit price: Money, exact, above zero; its shape only (TKT-01)', () => {
  it.each([['5.500', '5500.00'], ['5.500,50', '5500.50'], ['5500', '5500.00'], ['5500,5', '5500.50'], ['0,01', '0.01'], ['1.234.567', '1234567.00']])('"%s" is read as %s', (text, price) => {
    expect(parseLimitPrice(text)).toEqual({ state: 'valid', price });
  });
  it.each(['0', '0,00', '-5', '5.5', '5,123', '5e3', 'Rp5.500', '5 500', '5,5,5', '.5', ',5', 'abc', '1.2345.678'])('"%s" is refused (no rounding, no guess)', (text) => {
    expect(parseLimitPrice(text).state).toBe('invalid');
  });
  it.each([' 5.500', '5.500 ', '\t5500', '5500\n', '5.500,00,', '1E3', '5.500e0'])('Batch 13d: "%s" (whitespace, scientific notation, stray marks) is refused, never trimmed or repaired', (text) => {
    expect(parseLimitPrice(text).state).toBe('invalid');
  });
  it('Batch 13d: the largest accepted price has 13 integer digits and stays an exact string; one more digit is refused (no Number is built)', () => {
    expect(parseLimitPrice('9999999999999')).toEqual({ state: 'valid', price: '9999999999999.00' });
    expect(parseLimitPrice('10000000000000').state).toBe('invalid');
  });
  it('Batch 13d: formatted input is never silently reinterpreted: "5.500" is 5500 (and the reading says so), "5.5" is refused instead of becoming 5,5', () => {
    expect(evaluateTicket({ ...base, priceText: '5.500' }).priceReading).toBe('Dibaca sebagai Rp5.500,00 per lembar.');
    expect(evaluateTicket({ ...base, priceText: '5.5' }).priceReading).toBeNull();
    expect(evaluateTicket({ ...base, priceText: '5.5' }).fieldErrors.price).toMatch(/koma untuk desimal/i);
  });
  it('an empty price is "empty"', () => expect(parseLimitPrice('')).toEqual({ state: 'empty' }));
  it('refuses an absurdly long price', () => expect(parseLimitPrice('9'.repeat(40)).state).toBe('invalid'));
  it('the model has no price step and no price range: a price on no tick and far from the market is still only a well-formed price', () => {
    const result = evaluateTicket({ ...base, priceText: '5.501' });
    expect(result.fieldErrors.price).toBeNull();
    expect(result.priceReading).toBe('Dibaca sebagai Rp5.501,00 per lembar.');
    expect(evaluateTicket({ ...base, priceText: '1' }).fieldErrors.price).toBeNull();
  });
});

describe('tradability: official fields only; unknown is never tradable (TKT-12)', () => {
  it('ACTIVE and TRADING is tradable', () => expect(tradabilityOf(ACTIVE, TRADING).state).toBe('tradable'));
  it.each(['SUSPENDED', 'DELISTED'])('instrument status %s is blocked whatever the quote says', (status) => {
    expect(tradabilityOf({ status, lotSize: 100 }, TRADING).state).toBe('blocked');
  });
  it.each(['HALTED', 'SUSPENDED'])('quote %s is blocked', (tradingStatus) => expect(tradabilityOf(ACTIVE, { tradingStatus }).state).toBe('blocked'));
  it('a closed session, no quote, no instrument and an unknown status are unverified, never tradable', () => {
    expect(tradabilityOf(ACTIVE, { tradingStatus: 'CLOSED' }).state).toBe('unverified');
    expect(tradabilityOf(ACTIVE, null).state).toBe('unverified');
    expect(tradabilityOf(ACTIVE, { tradingStatus: null }).state).toBe('unverified');
    expect(tradabilityOf(null, TRADING).state).toBe('unverified');
    expect(tradabilityOf({ status: 'WEIRD' }, TRADING).state).toBe('unverified');
  });
});

describe('the evaluation is an explicit object; syntax is not permission', () => {
  it('everything well formed, tradable, funds known: syntactically valid, but NOT business-valid and NOT eligible for review (rules and estimates are not in the contract)', () => {
    const result = evaluateTicket(base);
    expect(result.syntaxValid).toBe(true);
    expect(result.businessValid).toBe(false);
    expect(result.reviewEligible).toBe(false);
    expect(result.shares).toBe('500');
    expect(result.sharesReading).toBe('5 lot = 500 lembar.');
    expect(result.requirements.join(' ')).toMatch(/TKT-01/);
    expect(result.requirements.join(' ')).toMatch(/TKT-02/);
    expect(result.requirements.join(' ')).toMatch(/13c/);
    expect(result.checks).toEqual({ inputSyntax: 'verified', quantityUnit: 'verified', instrumentIdentity: 'verified', tradability: 'verified', accountRun: 'verified', priceRule: 'pending', priceLimit: 'pending', funding: 'pending', estimates: 'pending' });
  });
  it('no combination of inputs makes a ticket eligible while the constraints are unverified', () => {
    for (const side of ['BUY', 'SELL']) for (const priceText of ['', '5.500', 'x']) for (const lotsText of ['', '1', '1.5', '999']) {
      expect(evaluateTicket({ ...base, side, priceText, lotsText, sellable: { kind: 'known', value: 100000 } }).reviewEligible).toBe(false);
    }
  });
  it('incomplete input is not valid: empty fields have no error yet but the ticket is not syntactically valid', () => {
    const result = evaluateTicket({ ...base, priceText: '', lotsText: '' });
    expect(result.fieldErrors).toEqual({ price: null, lots: null });
    expect(result.syntaxValid).toBe(false);
  });
  it('lists what is missing: no account/run, no lot size, an unverified session, unknown funds', () => {
    const text = evaluateTicket({ ...base, workspaceKnown: false, fundsKnown: false, instrument: { status: 'ACTIVE', lotSize: null }, quote: null }).requirements.join(' | ');
    expect(text).toMatch(/Akun dan periode/);
    expect(text).toMatch(/Ukuran lot/);
    expect(text).toMatch(/sesi perdagangan/);
    expect(text).toMatch(/Daya beli belum dapat dibaca/);
    expect(evaluateTicket({ ...base, side: 'SELL', fundsKnown: false }).requirements.join(' ')).toMatch(/yang bisa dijual belum dapat dibaca/);
  });
});

describe('Beli and Jual use their own rule (never the other\'s)', () => {
  it('SELL: more shares than the contract\'s sellable quantity is an error on the lots; exactly the sellable quantity is not', () => {
    const sellable = { kind: 'known', value: 700 };
    expect(evaluateTicket({ ...base, side: 'SELL', lotsText: '8', sellable }).fieldErrors.lots).toMatch(/melebihi/);
    expect(evaluateTicket({ ...base, side: 'SELL', lotsText: '7', sellable }).fieldErrors.lots).toBeNull();
  });
  it('SELL with an unknown sellable quantity says nothing about the amount (null is not zero)', () => {
    expect(evaluateTicket({ ...base, side: 'SELL', lotsText: '8', sellable: { kind: 'unknown' } }).fieldErrors.lots).toBeNull();
  });
  it('SELL with a KNOWN zero sellable quantity refuses any amount', () => {
    expect(evaluateTicket({ ...base, side: 'SELL', lotsText: '1', sellable: { kind: 'known', value: 0 } }).fieldErrors.lots).toMatch(/melebihi/);
  });
  it('BUY never uses the holdings rule: the same amount is not an error for BUY even when the sellable quantity is known and smaller', () => {
    expect(evaluateTicket({ ...base, side: 'BUY', lotsText: '8', sellable: { kind: 'known', value: 700 } }).fieldErrors.lots).toBeNull();
  });
  it('no value, fee or total is computed: the evaluation has no such field', () => {
    expect(Object.keys(evaluateTicket(base)).sort()).toEqual(['businessValid', 'checks', 'fieldErrors', 'lots', 'price', 'priceReading', 'requirements', 'reviewEligible', 'shares', 'sharesReading', 'syntaxValid', 'tradability']);
  });
});

describe('the checks of review eligibility, one by one (Batch 13c)', () => {
  it('SELL funding is verified only when the shares fit the sellable quantity; invalid when they do not; unverified when the figure is unknown', () => {
    const sell = { ...base, side: 'SELL' };
    expect(evaluateTicket({ ...sell, sellable: { kind: 'known', value: 700 } }).checks.funding).toBe('verified');
    expect(evaluateTicket({ ...sell, lotsText: '8', sellable: { kind: 'known', value: 700 } }).checks.funding).toBe('invalid');
    expect(evaluateTicket({ ...sell, sellable: { kind: 'unknown' } }).checks.funding).toBe('unverified');
  });
  it('BUY funding is never "verified" while the fees are unknown, even with a known buying power (no sufficiency can be decided)', () => {
    expect(evaluateTicket(base).checks.funding).toBe('pending');
    expect(evaluateTicket({ ...base, fundsKnown: false }).checks.funding).toBe('unverified');
  });
  it('an empty form is "incomplete", a malformed one "invalid", a blocked instrument "invalid", a missing one "unverified"', () => {
    expect(evaluateTicket({ ...base, priceText: '', lotsText: '' }).checks.inputSyntax).toBe('incomplete');
    expect(evaluateTicket({ ...base, lotsText: '1.5' }).checks.inputSyntax).toBe('invalid');
    expect(evaluateTicket({ ...base, instrument: { status: 'SUSPENDED', lotSize: 100 } }).checks.tradability).toBe('invalid');
    expect(evaluateTicket({ ...base, instrument: null }).checks.instrumentIdentity).toBe('unverified');
    expect(evaluateTicket({ ...base, instrument: { status: 'ACTIVE', lotSize: null } }).checks.quantityUnit).toBe('unverified');
  });
  it('a quantity that a JSON number cannot carry exactly is refused (TKT-19): above 2^53-1 shares; at the limit it is allowed', () => {
    expect(MAX_ORDER_SHARES).toBe(9007199254740991n);
    const over = evaluateTicket({ ...base, lotsText: '2', instrument: { status: 'ACTIVE', lotSize: 9007199254740991 } });
    expect(over.fieldErrors.lots).toMatch(/terlalu besar/);
    expect(over.checks.quantityUnit).toBe('invalid');
    expect(over.syntaxValid).toBe(false);
    expect(evaluateTicket({ ...base, lotsText: '1', instrument: { status: 'ACTIVE', lotSize: 9007199254740991 } }).fieldErrors.lots).toBeNull();
  });
  it('the review stays ineligible for every verified check as long as the contract facts are false', () => {
    const result = evaluateTicket({ ...base, side: 'SELL', sellable: { kind: 'known', value: 700 } });
    expect(Object.entries(result.checks).filter(([, v]) => v !== 'verified').map(([k]) => k).sort()).toEqual(['estimates', 'priceLimit', 'priceRule']);
    expect(result.reviewEligible).toBe(false);
  });
});
