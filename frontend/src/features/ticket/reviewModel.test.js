// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildReview, isReviewCurrent, reviewSnapshot } from './reviewModel.js';
import { evaluateTicket } from './ticketModel.js';

/** Batch 13c: the pure model of the order review. node evidence: no DOM, no network. */
const INSTRUMENT = { instrumentId: 1, symbol: 'DEMO-A', name: 'Saham sintetis A', status: 'ACTIVE', lotSize: 100 };
const evalOf = (extra = {}) => evaluateTicket({ side: 'BUY', priceText: '5.500', lotsText: '5', instrument: INSTRUMENT, quote: { tradingStatus: 'TRADING' }, sellable: { kind: 'known', value: 700 }, fundsKnown: true, workspaceKnown: true, ...extra });
const buy = (extra = {}) => buildReview({ instrument: INSTRUMENT, side: 'BUY', evaluation: evalOf(), funds: { kind: 'money', value: '3427155.50' }, lastPrice: '5500.00', ...extra });
const VERIFIED_ALL = { reviewEligible: true, checks: { inputSyntax: 'verified', quantityUnit: 'verified', instrumentIdentity: 'verified', tradability: 'verified', accountRun: 'verified', priceRule: 'verified', priceLimit: 'verified', funding: 'verified', estimates: 'verified' } };

describe('what the review holds: only selected, verified values', () => {
  it('carries the instrument, the side, the order type, the limit price, the lots and the shares as the ticket read them (strings, exact)', () => {
    const review = buy();
    expect(review.instrument).toEqual({ instrumentId: 1, symbol: 'DEMO-A', name: 'Saham sintetis A' });
    expect(review).toMatchObject({ side: 'BUY', sideLabel: 'Beli', word: 'beli', orderType: 'LIMIT', timeInForce: 'DAY', orderTypeLabel: 'Limit, berlaku hari ini', price: '5500.00', lots: '5', shares: '500', sharesText: '500', lotSize: 100 });
    expect(typeof review.shares).toBe('string');
  });
  it('the side\'s own figure: BUY = buying power labelled "Daya beli"; SELL = sellable shares labelled "Bisa dijual"', () => {
    expect(buy().funds).toEqual({ label: 'Daya beli', kind: 'money', value: '3427155.50' });
    const sell = buildReview({ instrument: INSTRUMENT, side: 'SELL', evaluation: evalOf({ side: 'SELL' }), funds: { kind: 'text', value: '700 lembar' } });
    expect(sell.funds).toEqual({ label: 'Bisa dijual', kind: 'text', value: '700 lembar' });
    expect(sell.word).toBe('jual');
  });
  it('the latest market price is carried apart and never becomes the limit price', () => {
    const review = buildReview({ instrument: INSTRUMENT, side: 'BUY', evaluation: evalOf({ priceText: '' }), funds: null, lastPrice: '5500.00' });
    expect(review.lastPrice).toBe('5500.00');
    expect(review.price).toBeNull();
  });
  it('null stays null: no price, no shares, no figure and no estimate become zero; a malformed money is dropped, not repaired', () => {
    const review = buildReview({ instrument: INSTRUMENT, side: 'BUY', evaluation: evalOf({ priceText: '', lotsText: '' }), funds: { kind: 'money', value: '12' }, lastPrice: 'x' });
    expect(review).toMatchObject({ price: null, lots: null, shares: null, sharesText: null, funds: null, lastPrice: null });
    expect(review.estimates).toEqual({ value: null, fees: null, total: null });
  });
  it('a "0.00" buying power is a figure (zero is a value the server gave), not "unavailable"', () => {
    expect(buy({ funds: { kind: 'money', value: '0.00' } }).funds.value).toBe('0.00');
  });
  it('quantity in lots and in shares are exact text; a huge lot size does not lose digits', () => {
    const big = { ...INSTRUMENT, lotSize: 1000000 };
    const review = buildReview({ instrument: big, side: 'BUY', evaluation: evalOf({ instrument: big, lotsText: '999999999' }), funds: null });
    expect(review.shares).toBe('999999999000000');
    expect(review.sharesText).toBe('999.999.999.000.000');
  });
  it('a quantity beyond what a request can carry has no figures (the quantity is refused upstream)', () => {
    const wide = { ...INSTRUMENT, lotSize: 9007199254740991 };
    const review = buildReview({ instrument: wide, side: 'BUY', evaluation: evalOf({ instrument: wide, lotsText: '2' }), funds: null });
    expect(review.shares).toBeNull();
    expect(review.status).toBe('invalid');
  });
});

describe('estimates: an input from a verified source, never computed here (TKT-02)', () => {
  it('with no source the value, fees and total are null, whatever the price and quantity are (nothing is multiplied)', () => {
    const review = buy();
    expect(review.estimates).toEqual({ value: null, fees: null, total: null });
    expect(JSON.stringify(review)).not.toMatch(/2750000/);
  });
  it('an incomplete estimate from a source is refused as a whole: the review says so and stays unavailable', () => {
    const review = buy({ estimates: { value: '2750000.00', fees: null, total: null } });
    expect(review.status).toBe('unavailable');
    expect(review.blockers.some((b) => b.check === 'estimates' && b.kind === 'unavailable')).toBe(true);
  });
  it('a malformed estimate amount is dropped to null', () => {
    expect(buy({ estimates: { value: '2750000', fees: '1', total: 'x' } }).estimates).toEqual({ value: null, fees: null, total: null });
  });
});

describe('status: unavailable > invalid > incomplete > contract-pending > ready; Review is never "ready" from a missing rule', () => {
  it('today\'s application: a complete, valid BUY is "contract-pending" with the price rule, the price limit, the funding and the estimates named, and it is not confirmable', () => {
    const review = buy();
    expect(review.status).toBe('contract-pending');
    expect(review.blockers.map((b) => b.check).sort()).toEqual(['estimates', 'funding', 'priceLimit', 'priceRule']);
    expect(review.blockers.every((b) => b.kind === 'contract-pending')).toBe(true);
    expect(review.confirmable).toBe(false);
  });
  it('the same for SELL, where the funding is verified and only the rules and the estimates are pending', () => {
    const review = buildReview({ instrument: INSTRUMENT, side: 'SELL', evaluation: evalOf({ side: 'SELL' }), funds: { kind: 'text', value: '700 lembar' } });
    expect(review.status).toBe('contract-pending');
    expect(review.blockers.map((b) => b.check).sort()).toEqual(['estimates', 'priceLimit', 'priceRule']);
  });
  it('invalid input is "invalid"; empty input is "incomplete"; a missing instrument or account is "unavailable"', () => {
    expect(buy({ evaluation: evalOf({ lotsText: '1.5' }) }).status).toBe('invalid');
    expect(buy({ evaluation: evalOf({ priceText: '', lotsText: '' }) }).status).toBe('incomplete');
    expect(buildReview({ instrument: null, side: 'BUY', evaluation: evalOf({ instrument: null }), funds: null }).status).toBe('unavailable');
    expect(buy({ evaluation: evalOf({ workspaceKnown: false }) }).status).toBe('unavailable');
    expect(buy({ evaluation: evalOf({ quote: null }) }).status).toBe('unavailable'); // tradability unknown
  });
  it('a blocked instrument is "invalid" for review (it cannot be traded)', () => {
    expect(buy({ evaluation: evalOf({ instrument: { ...INSTRUMENT, status: 'SUSPENDED' } }) }).status).toBe('invalid');
  });
  it('unknown side and a bad instrument id are "unavailable" with no figures', () => {
    expect(buildReview({ instrument: INSTRUMENT, side: 'HOLD', evaluation: evalOf(), funds: null })).toMatchObject({ status: 'unavailable', side: null, word: null, funds: null });
    for (const instrumentId of [0, -1, 1.5, '1', null, undefined, Number.MAX_SAFE_INTEGER + 1]) {
      const review = buildReview({ instrument: { ...INSTRUMENT, instrumentId }, side: 'BUY', evaluation: evalOf(), funds: null });
      expect(review.instrument, String(instrumentId)).toBeNull();
      expect(review.status).toBe('unavailable');
      expect(review.price).toBeNull();
    }
  });
  it('a missing evaluation is "unavailable", never ready', () => {
    expect(buildReview({ instrument: INSTRUMENT, side: 'BUY', evaluation: null, funds: null }).status).toBe('unavailable');
  });
  it('"ready" needs an eligible ticket AND all three estimates; either alone is not enough; and even ready is never confirmable (sending is Batch 14)', () => {
    const estimates = { value: '2750000.00', fees: '4125.00', total: '2754125.00' };
    const eligible = { ...evalOf(), ...VERIFIED_ALL };
    expect(buildReview({ instrument: INSTRUMENT, side: 'BUY', evaluation: eligible, funds: null, estimates }).status).toBe('ready');
    expect(buildReview({ instrument: INSTRUMENT, side: 'BUY', evaluation: eligible, funds: null }).status).toBe('contract-pending'); // no estimates: not ready, and it says why
    expect(buildReview({ instrument: INSTRUMENT, side: 'BUY', evaluation: eligible, funds: null }).blockers.map((b) => b.check)).toEqual(['estimates']);
    expect(buildReview({ instrument: INSTRUMENT, side: 'BUY', evaluation: { ...eligible, reviewEligible: false }, funds: null, estimates }).status).toBe('contract-pending');
    expect(buildReview({ instrument: INSTRUMENT, side: 'BUY', evaluation: eligible, funds: null, estimates }).confirmable).toBe(false);
  });
  it('the ticket evaluation itself is not eligible today, so a review built from it is never ready whatever is typed', () => {
    for (const side of ['BUY', 'SELL']) for (const lotsText of ['1', '5', '7']) {
      const review = buildReview({ instrument: INSTRUMENT, side, evaluation: evalOf({ side, lotsText }), funds: null, estimates: { value: '1.00', fees: '1.00', total: '2.00' } });
      expect(review.status).not.toBe('ready');
      expect(review.confirmable).toBe(false);
    }
  });
});

describe('a review is only valid for the context and values it was taken from', () => {
  const take = (review, key = '1:1:2:1') => reviewSnapshot(review, key);
  it('is current for the same context, side, price, quantity and figures', () => {
    const review = buy();
    expect(isReviewCurrent(take(review), buy(), '1:1:2:1')).toBe(true);
  });
  it.each([
    ['another account', () => buy(), '1:2:2:1'],
    ['another run', () => buy(), '1:1:5:1'],
    ['another instrument', () => buy(), '1:1:2:2'],
    ['another login session', () => buy(), '2:1:2:1'],
    ['another side', () => buildReview({ instrument: INSTRUMENT, side: 'SELL', evaluation: evalOf({ side: 'SELL' }), funds: { kind: 'text', value: '700 lembar' } }), '1:1:2:1'],
    ['another price', () => buy({ evaluation: evalOf({ priceText: '5.525' }) }), '1:1:2:1'],
    ['another quantity', () => buy({ evaluation: evalOf({ lotsText: '6' }) }), '1:1:2:1'],
    ['another buying power', () => buy({ funds: { kind: 'money', value: '1.00' } }), '1:1:2:1'],
    ['the figure becoming unavailable', () => buy({ funds: null }), '1:1:2:1'],
    ['the trading status turning to halted', () => buy({ evaluation: evalOf({ quote: { tradingStatus: 'HALTED' } }) }), '1:1:2:1'],
    ['the trading status becoming unknown', () => buy({ evaluation: evalOf({ quote: null }) }), '1:1:2:1'],
    ['the instrument being suspended', () => buy({ evaluation: evalOf({ instrument: { ...INSTRUMENT, status: 'SUSPENDED' } }) }), '1:1:2:1'],
  ])('is stale after %s', (_name, next, key) => {
    expect(isReviewCurrent(take(buy()), next(), key)).toBe(false);
  });
  it('no snapshot is never current', () => expect(isReviewCurrent(null, buy(), 'k')).toBe(false));
  it('a snapshot is frozen and holds no request, token or storage', () => {
    const snapshot = take(buy());
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.keys(snapshot).sort()).toEqual(['blocked', 'contextKey', 'fundsValue', 'instrumentId', 'lots', 'price', 'shares', 'side']);
  });
});
