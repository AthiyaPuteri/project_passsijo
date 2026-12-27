import { formatIDR, isCanonicalMoney, moneyToMinor, parseMoneyInput } from '../../utils/money.js';
import { isOnPriceStep, neighbourPrice, priceStepAt } from '../../utils/priceSteps.js';

/**
 * The rules of the order ticket as PURE functions: no React, no request, no store, no clock. Everything here is what the API contract (openapi.yaml) states, and nothing else.
 *
 * What the contract states (and this model uses):
 * - the order is a LIMIT order for the DAY (PlaceOrderRequest: orderType and timeInForce are constants);
 * - `quantity` is a whole number of SHARES, at least 1, "a multiple of the lot size"; `Instrument.lotSize` is the shares per lot (null when the rule is not known);
 * - `limitPrice` is Money (a canonical two-decimal string); the ticket's fields stay text until they are parsed here, and money is never a float;
 * - a limit price is a whole multiple of the price step of its level (schema PriceStepRules, TKT-01 resolved);
 * - a suspended or delisted instrument takes no order; outside trading hours an order waits for the next trading day (POST /orders: QUEUED).
 *
 * What it leaves to the server on purpose: today's price limits, the value, the fees and whether the cash or shares are enough. The server answers all of them, with the order's own checks, when the customer asks
 * to review (GET /orders/estimate, TKT-02 resolved). A rule that is not known here never blocks and never passes by itself: the server decides.
 */
export const ORDER_TYPE = 'LIMIT';
export const TIME_IN_FORCE = 'DAY';
export const SIDES = Object.freeze(['BUY', 'SELL']);

/**
 * The largest quantity a future order request can carry. `PlaceOrderRequest.quantity` is a JSON integer with a minimum of 1 and NO stated maximum or format (int32/int64), and a JSON number is exact only up to
 * 2^53 - 1: a bigger quantity could not be sent without changing its value. BigInt keeps the arithmetic exact here, but it is no proof that the server accepts such a number (TKT-19), so an amount above
 * this limit is refused. The server's own ceiling is unknown and may be lower.
 */
import { sentences, translate } from '../../i18n/translate.js';
import { TICKET_MESSAGES } from './messages.js';

const sayIn = (language) => (key, values) => translate(TICKET_MESSAGES, language, key, values);

export const MAX_ORDER_SHARES = BigInt(Number.MAX_SAFE_INTEGER);

const MAX_LOT_DIGITS = 9;
const MAX_PRICE_DIGITS = 13;

/**
 * The lots field. Only ungrouped digits, no sign, no zero at the start: "1.5", "1,5", "5 ", "05", "0", "-1", "1e3" and "٣" are each refused with a reason, never repaired or truncated.
 * @returns {{ state: 'empty' } | { state: 'invalid', error: string } | { state: 'valid', lots: string }} `lots` is the canonical text of a whole number
 */
export function parseLots(text, language = 'id') {
  const say = sayIn(language);
  if (text === '') return { state: 'empty' };
  if (/[.,]/.test(text) && /^\d[\d.,]*$/.test(text)) return { state: 'invalid', error: say('lots.fraction') };
  if (!/^\d+$/.test(text)) return { state: 'invalid', error: say('lots.digits') };
  if (/^0+$/.test(text)) return { state: 'invalid', error: say('lots.min') };
  if (text.startsWith('0')) return { state: 'invalid', error: say('lots.leadingZero') };
  if (text.length > MAX_LOT_DIGITS) return { state: 'invalid', error: say('lots.tooBig') };
  return { state: 'valid', lots: text };
}

/**
 * The limit price field, in the Indonesian way the shared money input reads ("5.500" = 5500.00, "5.500,50"; "," is the decimal mark), which is exact: no float, no rounding. A price must be above zero.
 * This checks the SHAPE of a price only: its step is checked by evaluateTicket, today's limits by the server.
 * @returns {{ state: 'empty' } | { state: 'invalid', error: string } | { state: 'valid', price: string }} `price` is canonical Money
 */
export function parseLimitPrice(input, language = 'id') {
  const say = sayIn(language);
  const text = input.trim(); // spaces around a pasted price change nothing
  if (text === '') return { state: 'empty' };
  // A space INSIDE it could change the amount ("5 500"), so that is refused with its reason, never repaired.
  if (/\s/.test(text)) return { state: 'invalid', error: say('price.spaces') };
  if (text.length > MAX_PRICE_DIGITS + 4) return { state: 'invalid', error: say('price.tooLong') };
  const parsed = parseMoneyInput(text);
  if (!parsed.ok) {
    return { state: 'invalid', error: say('price.format') };
  }
  if (parsed.value === '0.00') return { state: 'invalid', error: say('price.zero') };
  if (parsed.value.split('.')[0].length > MAX_PRICE_DIGITS) return { state: 'invalid', error: say('price.tooBig') };
  return { state: 'valid', price: parsed.value };
}

/** Whole-number text with a dot between groups of three ("1000000" -> "1.000.000"); text only, never a float. */
export const groupDigits = (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** The shares of a number of lots, exactly (BigInt), as canonical text; null when the lot size is not known (nothing is assumed). */
export function sharesOf(lots, lotSize) {
  if (lotSize === null || lotSize === undefined || !Number.isSafeInteger(lotSize) || lotSize < 1) return null;
  return String(BigInt(lots) * BigInt(lotSize));
}

/** The largest number of lots the field takes: as many digits as parseLots allows. */
const MAX_FIELD_LOTS = 10n ** BigInt(MAX_LOT_DIGITS) - 1n;

/**
 * The most whole lots the side's own figure covers: the "Maks. dana" / "Max cash" (BUY) and "Maks. dimiliki" / "Max owned" (SELL) buttons of the ticket. Exact (BigInt), always rounded down.
 * - BUY: buying power ÷ (limit price × lot size). FEES ARE NOT IN IT: the fee schedule is the server's and the contract does not give it, so the server's estimate at review is what says the order fits (it may
 *   then ask for fewer lots). The simulation has no trading limit apart from buying power (no margin), so there is no second figure to buy against.
 * - SELL: the contract's sellable quantity ÷ lot size (shares that do not make a whole lot cannot be sold in lots).
 * Capped at the largest quantity the field and an order request can carry, never above what the figure covers.
 *
 * @param {object} input
 * @param {'BUY' | 'SELL'} input.side
 * @param {string | null} input.price the limit price as canonical Money, once it is valid and on its step (BUY only)
 * @param {number | null} input.lotSize
 * @param {string | null} [input.buyingPower] canonical Money, null while it is not known (BUY only)
 * @param {{ kind: 'known', value: number } | { kind: 'unknown' }} [input.sellable] SELL only
 * @returns {{ state: 'ready', lots: string } | { state: 'none' } | { state: 'needPrice' } | { state: 'unknown' }} `none` = not even one lot
 */
export function maxLotsOf({ side, price, lotSize, buyingPower = null, sellable = { kind: 'unknown' } }) {
  if (lotSize === null || lotSize === undefined || !Number.isSafeInteger(lotSize) || lotSize < 1) return { state: 'unknown' };
  const size = BigInt(lotSize);
  let lots;
  if (side === 'SELL') {
    if (sellable.kind !== 'known' || !Number.isSafeInteger(sellable.value)) return { state: 'unknown' };
    lots = sellable.value > 0 ? BigInt(sellable.value) / size : 0n;
  } else {
    if (price === null || !isCanonicalMoney(price) || moneyToMinor(price) <= 0n) return { state: 'needPrice' };
    if (buyingPower === null || !isCanonicalMoney(buyingPower)) return { state: 'unknown' };
    const cash = moneyToMinor(buyingPower);
    lots = cash > 0n ? cash / (moneyToMinor(price) * size) : 0n;
  }
  if (lots < 1n) return { state: 'none' };
  const ceiling = MAX_ORDER_SHARES / size < MAX_FIELD_LOTS ? MAX_ORDER_SHARES / size : MAX_FIELD_LOTS;
  return { state: 'ready', lots: String(lots < ceiling ? lots : ceiling) };
}

/**
 * What the − and + of the price field write: the next price on a step, and in an empty field the last price as a place to start. Null = the button has nothing to write (no known step, no price above zero, unreadable text).
 * @param {{ text: string, steps: object[] | null, lastPrice: string | null, direction: 1 | -1 }} input
 */
export function stepPriceText({ text, steps, lastPrice, direction }) {
  const typed = parseLimitPrice(text);
  const next = typed.state === 'empty' ? steps && lastPrice : typed.state === 'valid' ? neighbourPrice(typed.price, steps, direction) : null;
  if (!next || parseLimitPrice(priceText(next)).state !== 'valid') return null;
  return priceText(next);
}
const priceText = (price) => groupDigits(price.split('.')[0]) + (price.endsWith('.00') ? '' : `,${price.slice(-2)}`);

/** The same for the lots field: one lot more or less, never under one. */
export function stepLotsText({ text, direction }) {
  const typed = parseLots(text);
  if (typed.state === 'invalid') return null;
  const next = String(BigInt(typed.state === 'empty' ? 0 : typed.lots) + BigInt(direction));
  return parseLots(next).state === 'valid' ? next : null;
}

/**
 * Whether an order can be asked for, from the official fields only: `Instrument.status` and the quote's `tradingStatus`.
 * 'tradable' = ACTIVE and TRADING; 'closed' = ACTIVE outside the session (the order would wait for the next trading day); 'blocked' = SUSPENDED, DELISTED, or a halted/suspended quote;
 * 'unverified' = the instrument or its session is not known: nothing is claimed, and the server checks it at review.
 * @param {{ status: string } | null} instrument
 * @param {{ tradingStatus: string | null } | null} quote
 */
export function tradabilityOf(instrument, quote, language = 'id') {
  const say = sayIn(language);
  if (!instrument) return { state: 'unverified', reason: say('trade.noData') };
  if (instrument.status === 'SUSPENDED') return { state: 'blocked', reason: say('trade.suspended') };
  if (instrument.status === 'DELISTED') return { state: 'blocked', reason: say('trade.delisted') };
  if (instrument.status !== 'ACTIVE') return { state: 'blocked', reason: say('trade.unknown') };
  const session = quote?.tradingStatus ?? null;
  if (session === 'TRADING') return { state: 'tradable', reason: null };
  if (session === 'HALTED' || session === 'SUSPENDED') return { state: 'blocked', reason: say('trade.halted') };
  if (session === 'CLOSED') return { state: 'closed', reason: say('trade.closed') };
  return { state: 'unverified', reason: say('trade.unverified') };
}

/**
 * Everything the ticket may say about its own fields, as one explicit object. `reviewEligible` says the ticket may ASK for a review; only the server's estimate says the order could be placed.
 *
 * @param {object} input
 * @param {'BUY' | 'SELL'} input.side
 * @param {string} input.priceText
 * @param {string} input.lotsText
 * @param {{ status: string, lotSize: number | null, priceSteps?: object[] | null } | null} input.instrument
 * @param {{ tradingStatus: string | null } | null} input.quote
 * @param {{ kind: 'known', value: number } | { kind: 'unknown' }} [input.sellable] the contract's sellableQuantity (SELL only)
 * @param {boolean} input.fundsKnown whether the side's own figure (buying power for BUY, sellable shares for SELL) is known
 * @param {boolean} input.workspaceKnown whether the account and the run are known
 * @param {{ lowerLimit: string | null, upperLimit: string | null } | null} [input.today] today's price limits, as today's bar gives them
 */
export function evaluateTicket({ side, priceText, lotsText, instrument, quote, sellable = { kind: 'unknown' }, fundsKnown, workspaceKnown, today = null, language = 'id' }) {
  const say = sayIn(language);
  const price = parseLimitPrice(priceText, language);
  const lots = parseLots(lotsText, language);
  const lotSize = instrument ? instrument.lotSize : null;
  const steps = instrument?.priceSteps ?? null;
  const tradability = tradabilityOf(instrument, quote, language);
  const shares = lots.state === 'valid' ? sharesOf(lots.lots, lotSize) : null;
  const step = price.state === 'valid' ? priceStepAt(price.price, steps) : null;

  const fieldErrors = { price: price.state === 'invalid' ? price.error : null, lots: lots.state === 'invalid' ? lots.error : null };
  if (step !== null && isOnPriceStep(price.price, steps) === false) fieldErrors.price = say('check.step', { step: formatIDR(step) });
  // SELL only: the shares asked for against the shares the contract says can be sold. Both are verified numbers, so this is a direct comparison. BUY has no local check: it needs the fees, which the server gives.
  if (side === 'SELL' && shares !== null && sellable.kind === 'known' && BigInt(shares) > BigInt(sellable.value)) {
    fieldErrors.lots = say('check.overSellable');
  }
  if (shares !== null && BigInt(shares) > MAX_ORDER_SHARES) fieldErrors.lots = say('check.tooBigOrder');

  const fieldsValid = price.state === 'valid' && lots.state === 'valid' && fieldErrors.price === null && fieldErrors.lots === null && shares !== null;

  const requirements = []; // what keeps the review closed (besides the fields themselves)
  if (!workspaceKnown) requirements.push(say('need.workspace'));
  if (lotSize === null && instrument) requirements.push(say('need.lotSize'));
  const notes = []; // what the customer should know; the server decides these at review
  if (instrument && (tradability.state === 'closed' || tradability.state === 'unverified')) notes.push(tradability.reason);
  if (workspaceKnown && !fundsKnown) notes.push(say(side === 'BUY' ? 'note.buyingPower' : 'note.sellable'));

  // Today's limits only while the session runs: an order after the close belongs to the next trading day, which has its own limits.
  const range = tradability.state === 'tradable' && today?.lowerLimit && today?.upperLimit ? say('hint.range', { low: formatIDR(today.lowerLimit), high: formatIDR(today.upperLimit) }) : null;
  const reading = price.state === 'valid' ? [say('hint.reading', { price: formatIDR(price.price) }), step !== null && say('hint.step', { step: formatIDR(step) })] : [say('hint.write')];

  return {
    price,
    lots,
    shares,
    fieldErrors,
    fieldsValid,
    tradability,
    requirements,
    notes,
    reviewEligible: fieldsValid && instrument !== null && tradability.state !== 'blocked' && workspaceKnown,
    priceHint: sentences(...reading, range),
    sharesReading: shares !== null ? say('hint.shares', { lots: lots.lots, shares: groupDigits(shares) }) : null,
  };
}
