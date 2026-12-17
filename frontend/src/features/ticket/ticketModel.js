import { formatIDR, parseMoneyInput } from '../../utils/money.js';
import { isOnPriceStep, priceStepAt } from '../../utils/priceSteps.js';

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
export const MAX_ORDER_SHARES = BigInt(Number.MAX_SAFE_INTEGER);

const MAX_LOT_DIGITS = 9;
const MAX_PRICE_DIGITS = 13;

/**
 * The lots field. Only ungrouped digits, no sign, no zero at the start: "1.5", "1,5", "5 ", "05", "0", "-1", "1e3" and "٣" are each refused with a reason, never repaired or truncated.
 * @returns {{ state: 'empty' } | { state: 'invalid', error: string } | { state: 'valid', lots: string }} `lots` is the canonical text of a whole number
 */
export function parseLots(text) {
  if (text === '') return { state: 'empty' };
  if (/[.,]/.test(text) && /^\d[\d.,]*$/.test(text)) return { state: 'invalid', error: 'Jumlah lot harus bilangan bulat. Pecahan tidak diterima dan tidak dibulatkan.' };
  if (!/^\d+$/.test(text)) return { state: 'invalid', error: 'Isi jumlah lot dengan angka saja, tanpa spasi, tanda, atau huruf.' };
  if (/^0+$/.test(text)) return { state: 'invalid', error: 'Jumlah minimal 1 lot.' };
  if (text.startsWith('0')) return { state: 'invalid', error: 'Tulis jumlah tanpa angka nol di depan.' };
  if (text.length > MAX_LOT_DIGITS) return { state: 'invalid', error: 'Jumlah lot terlalu besar.' };
  return { state: 'valid', lots: text };
}

/**
 * The limit price field, in the Indonesian way the shared money input reads ("5.500" = 5500.00, "5.500,50"; "," is the decimal mark), which is exact: no float, no rounding. A price must be above zero.
 * This checks the SHAPE of a price only: its step is checked by evaluateTicket, today's limits by the server.
 * @returns {{ state: 'empty' } | { state: 'invalid', error: string } | { state: 'valid', price: string }} `price` is canonical Money
 */
export function parseLimitPrice(text) {
  if (text === '') return { state: 'empty' };
  // Batch 13d: the shared money reader trims the ends of its input; a ticket does not repair what was typed (the lots field refuses spaces the same way), so any whitespace is refused with its reason.
  if (/\s/.test(text)) return { state: 'invalid', error: 'Hapus spasi dari harga. Tulis angka saja, misalnya 5.500 atau 5.500,50.' };
  if (text.length > MAX_PRICE_DIGITS + 4) return { state: 'invalid', error: 'Harga terlalu panjang.' };
  const parsed = parseMoneyInput(text);
  if (!parsed.ok) {
    return { state: 'invalid', error: 'Tulis harga dalam rupiah, misalnya 5.500 atau 5.500,50. Koma untuk desimal; maksimal dua angka di belakang koma.' };
  }
  if (parsed.value === '0.00') return { state: 'invalid', error: 'Harga limit harus lebih dari nol.' };
  if (parsed.value.split('.')[0].length > MAX_PRICE_DIGITS) return { state: 'invalid', error: 'Harga terlalu besar.' };
  return { state: 'valid', price: parsed.value };
}

/** Whole-number text with a dot between groups of three ("1000000" -> "1.000.000"); text only, never a float. */
export const groupDigits = (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** The shares of a number of lots, exactly (BigInt), as canonical text; null when the lot size is not known (nothing is assumed). */
export function sharesOf(lots, lotSize) {
  if (lotSize === null || lotSize === undefined || !Number.isSafeInteger(lotSize) || lotSize < 1) return null;
  return String(BigInt(lots) * BigInt(lotSize));
}

/**
 * Whether an order can be asked for, from the official fields only: `Instrument.status` and the quote's `tradingStatus`.
 * 'tradable' = ACTIVE and TRADING; 'closed' = ACTIVE outside the session (the order would wait for the next trading day); 'blocked' = SUSPENDED, DELISTED, or a halted/suspended quote;
 * 'unverified' = the instrument or its session is not known: nothing is claimed, and the server checks it at review.
 * @param {{ status: string } | null} instrument
 * @param {{ tradingStatus: string | null } | null} quote
 */
export function tradabilityOf(instrument, quote) {
  if (!instrument) return { state: 'unverified', reason: 'Data saham belum tersedia.' };
  if (instrument.status === 'SUSPENDED') return { state: 'blocked', reason: 'Saham ini sedang dihentikan sementara. Order tidak dapat diisi.' };
  if (instrument.status === 'DELISTED') return { state: 'blocked', reason: 'Saham ini tidak lagi diperdagangkan. Order tidak dapat diisi.' };
  if (instrument.status !== 'ACTIVE') return { state: 'blocked', reason: 'Status saham tidak dikenali. Order tidak dapat diisi.' };
  const session = quote?.tradingStatus ?? null;
  if (session === 'TRADING') return { state: 'tradable', reason: null };
  if (session === 'HALTED' || session === 'SUSPENDED') return { state: 'blocked', reason: 'Perdagangan saham ini sedang dihentikan. Order tidak dapat diisi.' };
  if (session === 'CLOSED') return { state: 'closed', reason: 'Sesi simulasi sedang tutup. Order menunggu sampai sesi dibuka lagi.' };
  return { state: 'unverified', reason: 'Status sesi perdagangan belum tersedia. Server memeriksanya saat order ditinjau.' };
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
export function evaluateTicket({ side, priceText, lotsText, instrument, quote, sellable = { kind: 'unknown' }, fundsKnown, workspaceKnown, today = null }) {
  const price = parseLimitPrice(priceText);
  const lots = parseLots(lotsText);
  const lotSize = instrument ? instrument.lotSize : null;
  const steps = instrument?.priceSteps ?? null;
  const tradability = tradabilityOf(instrument, quote);
  const shares = lots.state === 'valid' ? sharesOf(lots.lots, lotSize) : null;
  const step = price.state === 'valid' ? priceStepAt(price.price, steps) : null;

  const fieldErrors = { price: price.state === 'invalid' ? price.error : null, lots: lots.state === 'invalid' ? lots.error : null };
  if (step !== null && isOnPriceStep(price.price, steps) === false) fieldErrors.price = `Di tingkat harga ini, harga harus kelipatan ${formatIDR(step)}.`;
  // SELL only: the shares asked for against the shares the contract says can be sold. Both are verified numbers, so this is a direct comparison. BUY has no local check: it needs the fees, which the server gives.
  if (side === 'SELL' && shares !== null && sellable.kind === 'known' && BigInt(shares) > BigInt(sellable.value)) {
    fieldErrors.lots = 'Jumlah melebihi saham yang bisa dijual.';
  }
  if (shares !== null && BigInt(shares) > MAX_ORDER_SHARES) fieldErrors.lots = 'Jumlah terlalu besar untuk dikirim sebagai satu order.';

  const fieldsValid = price.state === 'valid' && lots.state === 'valid' && fieldErrors.price === null && fieldErrors.lots === null && shares !== null;

  const requirements = []; // what keeps the review closed (besides the fields themselves)
  if (!workspaceKnown) requirements.push('Akun dan periode simulasi belum dipilih.');
  if (lotSize === null && instrument) requirements.push('Ukuran lot saham ini belum diberikan API, jadi jumlah lot belum dapat diubah menjadi lembar.');
  const notes = []; // what the customer should know; the server decides these at review
  if (instrument && (tradability.state === 'closed' || tradability.state === 'unverified')) notes.push(tradability.reason);
  if (workspaceKnown && !fundsKnown) notes.push(side === 'BUY' ? 'Daya beli belum dapat dibaca. Server memeriksanya saat order ditinjau.' : 'Jumlah yang bisa dijual belum dapat dibaca. Server memeriksanya saat order ditinjau.');

  // Today's limits only while the session runs: an order after the close belongs to the next trading day, which has its own limits.
  const range = tradability.state === 'tradable' && today?.lowerLimit && today?.upperLimit ? `Rentang hari ini ${formatIDR(today.lowerLimit)} sampai ${formatIDR(today.upperLimit)}.` : null;
  const reading = price.state === 'valid' ? `Dibaca sebagai ${formatIDR(price.price)} per lembar.${step !== null ? ` Kelipatan harga ${formatIDR(step)}.` : ''}` : 'Tulis harga dalam rupiah.';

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
    priceHint: range === null ? reading : `${reading} ${range}`,
    sharesReading: shares !== null ? `${lots.lots} lot = ${groupDigits(shares)} lembar.` : null,
  };
}
