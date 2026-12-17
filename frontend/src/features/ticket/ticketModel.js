import { formatIDR, parseMoneyInput } from '../../utils/money.js';

/**
 * The rules of the order ticket as PURE functions (Batch 13b): no React, no request, no store, no clock. Everything here is what the API contract (openapi.yaml) states, and nothing else.
 *
 * What the contract states (and this model uses):
 * - the order is a LIMIT order for the DAY (PlaceOrderRequest: orderType and timeInForce are constants);
 * - `quantity` is a whole number of SHARES, at least 1, "a multiple of the lot size"; `Instrument.lotSize` is the shares per lot (null when the rule is not known);
 * - `limitPrice` is Money (a canonical two-decimal string); the ticket's fields stay text until they are parsed here, and money is never a float;
 * - the instrument is tradable only as its `status` and the quote's `tradingStatus` say (ACTIVE; TRADING);
 * - BUY is checked by the server against `buyingPower`, SELL against settled shares not held by other orders (`sellableQuantity`).
 *
 * What the contract does NOT state, so this model does not decide it (CONTRACT PENDING, see docs/batches/batch-13-order-ticket.md):
 * - the SHAPE of `priceStepRules` and `priceLimit` (the OpenAPI calls them objects without a schema): no price step, no price range is validated, and no default tick is used (TKT-01);
 * - any estimate before the order is sent: the value, fees and reserved cash only come in the response of a placed order (TKT-02): none is computed.
 * Because of that no ticket is ever eligible for review in 13b: `reviewEligible` is false by construction until a later batch flips these facts with evidence.
 */
export const ORDER_TYPE = 'LIMIT';
export const TIME_IN_FORCE = 'DAY';
export const SIDES = Object.freeze(['BUY', 'SELL']);

/** What the contract fixes today. A fact becomes `true` only with a contract (or an approved clarification) behind it. */
export const VERIFIED = Object.freeze({
  priceRules: false, // TKT-01: priceStepRules / priceLimit have no schema
  estimates: false, // TKT-02: no pre-submission estimate endpoint
  reviewStage: false, // Batch 13c opens the review
});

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
 * This checks the SHAPE of a price only: whether it is on a price step or inside today's limits is not known (TKT-01).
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
 * Whether the instrument can be traded, from the official fields only: `Instrument.status` and the quote's `tradingStatus`.
 * 'tradable' = ACTIVE and TRADING; 'blocked' = SUSPENDED, DELISTED, or a halted/suspended quote; 'unverified' = anything else (no quote, quote not loaded, session closed): never shown as tradable.
 * A quote or an identity that merely exists is not proof of tradability.
 * @param {{ status: string } | null} instrument
 * @param {{ tradingStatus: string | null } | null} quote
 */
export function tradabilityOf(instrument, quote) {
  if (!instrument) return { state: 'unverified', reason: 'Data saham belum tersedia.' };
  if (instrument.status === 'SUSPENDED') return { state: 'blocked', reason: 'Saham ini sedang dihentikan sementara. Order tidak dapat diisi.' };
  if (instrument.status === 'DELISTED') return { state: 'blocked', reason: 'Saham ini tidak lagi diperdagangkan. Order tidak dapat diisi.' };
  if (instrument.status !== 'ACTIVE') return { state: 'unverified', reason: 'Status saham tidak dikenali.' };
  const session = quote?.tradingStatus ?? null;
  if (session === 'TRADING') return { state: 'tradable', reason: null };
  if (session === 'HALTED' || session === 'SUSPENDED') return { state: 'blocked', reason: 'Perdagangan saham ini sedang dihentikan. Order tidak dapat diisi.' };
  if (session === 'CLOSED') return { state: 'unverified', reason: 'Sesi simulasi sedang tutup. Belum ada kepastian apakah order diterima.' };
  return { state: 'unverified', reason: 'Status sesi perdagangan belum tersedia, jadi belum pasti saham ini dapat diperdagangkan.' };
}

/**
 * Everything the ticket may say about its own fields, as one explicit object. Syntax is not permission: `syntaxValid` says the two fields are well formed, `reviewEligible` says the ticket may go to
 * review, and the second needs every constraint verified (VERIFIED), which none is today.
 *
 * @param {object} input
 * @param {'BUY' | 'SELL'} input.side
 * @param {string} input.priceText
 * @param {string} input.lotsText
 * @param {{ status: string, lotSize: number | null } | null} input.instrument
 * @param {{ tradingStatus: string | null } | null} input.quote
 * @param {{ kind: 'known', value: number } | { kind: 'unknown' }} [input.sellable] the contract's sellableQuantity (SELL only)
 * @param {boolean} input.fundsKnown whether the side's own figure (buying power for BUY, sellable shares for SELL) is known
 * @param {boolean} input.workspaceKnown whether the account and the run are known
 */
export function evaluateTicket({ side, priceText, lotsText, instrument, quote, sellable = { kind: 'unknown' }, fundsKnown, workspaceKnown }) {
  const price = parseLimitPrice(priceText);
  const lots = parseLots(lotsText);
  const lotSize = instrument ? instrument.lotSize : null;
  const tradability = tradabilityOf(instrument, quote);
  const shares = lots.state === 'valid' ? sharesOf(lots.lots, lotSize) : null;

  const fieldErrors = { price: price.state === 'invalid' ? price.error : null, lots: lots.state === 'invalid' ? lots.error : null };
  // SELL only: the shares asked for against the shares the contract says can be sold. Both are verified numbers, so this is a direct comparison, not an estimate. BUY has no local check: it needs the value plus fees (TKT-02).
  if (side === 'SELL' && shares !== null && sellable.kind === 'known' && BigInt(shares) > BigInt(sellable.value)) {
    fieldErrors.lots = 'Jumlah melebihi saham yang bisa dijual.';
  }

  const withinWireLimit = shares === null || BigInt(shares) <= MAX_ORDER_SHARES;
  if (!withinWireLimit) fieldErrors.lots = 'Jumlah terlalu besar untuk dikirim sebagai satu order.';

  const syntaxValid = price.state === 'valid' && lots.state === 'valid' && fieldErrors.lots === null && shares !== null;

  const requirements = [];
  if (!workspaceKnown) requirements.push('Akun dan periode simulasi belum dipilih.');
  if (lotSize === null && instrument) requirements.push('Ukuran lot saham ini belum diberikan API, jadi jumlah lot belum dapat diubah menjadi lembar.');
  if (tradability.state !== 'tradable') requirements.push(tradability.reason);
  if (!fundsKnown) requirements.push(side === 'BUY' ? 'Daya beli belum dapat dibaca.' : 'Jumlah yang bisa dijual belum dapat dibaca.');
  if (!VERIFIED.priceRules) requirements.push('Kelipatan harga dan batas harga harian belum ditetapkan dalam kontrak API (TKT-01), jadi harga belum dapat diperiksa.');
  if (!VERIFIED.estimates) requirements.push('Perkiraan nilai, biaya, dan dana yang ditahan belum tersedia dari API sebelum order dikirim (TKT-02).');
  if (!VERIFIED.reviewStage) requirements.push('Peninjauan order belum dapat dibuka dari tiket: dialognya sudah ada (Batch 13c), tetapi pintunya terkunci sampai aturan harga dan perkiraan terverifikasi.');

  const sellFits = side === 'SELL' && sellable.kind === 'known' && shares !== null && BigInt(shares) <= BigInt(sellable.value);
  /**
   * Each constraint on its own: 'verified' (the contract and the data prove it), 'invalid' (the data proves it is not met), 'incomplete' (nothing typed yet), 'unverified' (the data needed is missing),
   * 'pending' (the CONTRACT does not say yet). Review eligibility needs every one to be 'verified'; a missing rule is never a passing rule.
   */
  const anyInvalid = price.state === 'invalid' || lots.state === 'invalid' || fieldErrors.lots !== null;
  const checks = {
    inputSyntax: syntaxValid ? 'verified' : anyInvalid ? 'invalid' : 'incomplete',
    quantityUnit: lotSize === null && instrument ? 'unverified' : !instrument ? 'unverified' : lots.state === 'empty' ? 'incomplete' : shares !== null && withinWireLimit && lots.state === 'valid' ? 'verified' : 'invalid',
    instrumentIdentity: instrument ? 'verified' : 'unverified',
    tradability: tradability.state === 'tradable' ? 'verified' : tradability.state === 'blocked' ? 'invalid' : 'unverified',
    accountRun: workspaceKnown ? 'verified' : 'unverified',
    priceRule: VERIFIED.priceRules ? 'verified' : 'pending',
    priceLimit: VERIFIED.priceRules ? 'verified' : 'pending',
    // BUY: the buying power is known, but whether it covers the value plus fees cannot be decided without the fees (TKT-02), so it stays 'pending'. SELL: the sellable quantity is a verified number.
    funding: side === 'SELL' ? (sellFits ? 'verified' : fieldErrors.lots !== null && sellable.kind === 'known' ? 'invalid' : 'unverified') : fundsKnown ? (VERIFIED.estimates ? 'verified' : 'pending') : 'unverified',
    estimates: VERIFIED.estimates ? 'verified' : 'pending',
  };

  const reviewEligible = syntaxValid && tradability.state === 'tradable' && fundsKnown && workspaceKnown && VERIFIED.priceRules && VERIFIED.estimates && VERIFIED.reviewStage;
  return {
    price,
    lots,
    shares,
    fieldErrors,
    syntaxValid,
    businessValid: false, // never decided by the frontend: the server decides (INVALID_PRICE_STEP, PRICE_OUTSIDE_LIMIT, INSUFFICIENT_*)
    tradability,
    requirements,
    reviewEligible,
    checks,
    priceReading: price.state === 'valid' ? `Dibaca sebagai ${formatIDR(price.price)} per lembar.` : null,
    sharesReading: shares !== null ? `${lots.lots} lot = ${groupDigits(shares)} lembar.` : null,
  };
}
