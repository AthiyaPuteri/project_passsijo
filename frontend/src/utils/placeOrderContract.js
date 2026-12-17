import { isValidId } from './identifiers.js';
import { isCanonicalMoney } from './money.js';

/**
 * The request of POST /orders as the contract states it (Batch 14b). Source: backend/docs/openapi.yaml (read only), schema PlaceOrderRequest: `additionalProperties: false`, required `accountId`, `paperRunId`, `instrumentId`,
 * `side` (BUY | SELL), `orderType` (const LIMIT), `quantity` (integer, minimum 1, SHARES), `limitPrice` (Money: a string with two decimals), `timeInForce` (const DAY).
 *
 * This only SHAPES a request. It does not say the order may be sent: whether the price is on a price step or inside the limits, whether there is buying power, and whether the instrument may be traded are decided by
 * the ticket (ticketModel.js, still contract-gated: TKT-01, TKT-02) and by the server. A request that passes here is well formed and nothing more.
 *
 * Numbers: the price stays the canonical string; the quantity is a Number only after it is proven an exact safe integer (a JSON number is exact only to 2^53 - 1; BigInt can not be put into JSON at all). The quantity limit is
 * the limit of a JSON number, NOT a business limit of the server, which the contract does not state (TKT-19).
 *
 * No React, no store, no network, no fee, no tick.
 */
export const PLACE_ORDER_FIELDS = Object.freeze(['accountId', 'paperRunId', 'instrumentId', 'side', 'orderType', 'quantity', 'limitPrice', 'timeInForce']);

/** The largest quantity a JSON number carries exactly. Not the server's business limit. */
export const MAX_WIRE_QUANTITY = BigInt(Number.MAX_SAFE_INTEGER);

const MAX_PRICE_INTEGER_DIGITS = 13; // what the ticket already accepts (NUMBER(15,2)); the contract's Money has no stated maximum

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));

/** Money for an order price: canonical, above zero, not negative, at most 13 digits before the point. */
function isOrderPrice(value) {
  return isCanonicalMoney(value) && !value.startsWith('-') && value !== '0.00' && value.split('.')[0].length <= MAX_PRICE_INTEGER_DIGITS;
}

/**
 * @param {object} input
 * @param {unknown} input.accountId @param {unknown} input.paperRunId @param {unknown} input.instrumentId positive whole numbers
 * @param {unknown} input.side 'BUY' | 'SELL'
 * @param {unknown} input.price canonical Money text (what the ticket parsed)
 * @param {unknown} input.shares the whole number of SHARES as digit text (lots times lot size, already exact), never a Number
 * @returns {{ ok: true, request: Readonly<object> } | { ok: false, field: string, reason: string }}
 */
export function buildPlaceOrderRequest(input) {
  if (!isPlainObject(input)) return { ok: false, field: 'input', reason: 'NOT_AN_OBJECT' };
  const { accountId, paperRunId, instrumentId, side, price, shares } = input;
  for (const [field, value] of [['accountId', accountId], ['paperRunId', paperRunId], ['instrumentId', instrumentId]]) {
    if (!isValidId(value)) return { ok: false, field, reason: 'NOT_A_POSITIVE_ID' };
  }
  if (side !== 'BUY' && side !== 'SELL') return { ok: false, field: 'side', reason: 'UNSUPPORTED_SIDE' };
  if (!isOrderPrice(price)) return { ok: false, field: 'limitPrice', reason: 'NOT_CANONICAL_POSITIVE_MONEY' };
  if (typeof shares !== 'string' || !/^[1-9]\d*$/.test(shares)) return { ok: false, field: 'quantity', reason: 'NOT_A_WHOLE_NUMBER_TEXT' };
  if (BigInt(shares) > MAX_WIRE_QUANTITY) return { ok: false, field: 'quantity', reason: 'ABOVE_EXACT_JSON_NUMBER' };
  const quantity = Number(shares);
  if (!Number.isSafeInteger(quantity) || String(quantity) !== shares) return { ok: false, field: 'quantity', reason: 'NOT_EXACT_AS_NUMBER' };
  return { ok: true, request: Object.freeze({ accountId, paperRunId, instrumentId, side, orderType: 'LIMIT', quantity, limitPrice: price, timeInForce: 'DAY' }) };
}

/** Whether a value is exactly a PlaceOrderRequest: all eight fields, no other, each of the contract's kind. A service refuses anything else before it sends. */
export function isPlaceOrderRequest(value) {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== PLACE_ORDER_FIELDS.length || !PLACE_ORDER_FIELDS.every((field) => keys.includes(field))) return false;
  return isValidId(value.accountId) && isValidId(value.paperRunId) && isValidId(value.instrumentId)
    && (value.side === 'BUY' || value.side === 'SELL')
    && value.orderType === 'LIMIT' && value.timeInForce === 'DAY'
    && Number.isSafeInteger(value.quantity) && value.quantity >= 1
    && isOrderPrice(value.limitPrice);
}

/** The same request gives the same text, whatever the order of the keys: it tells "the same intent" from "another one" (the server compares in the same spirit). Text only; it is not a hash and proves nothing to the server. */
export function fingerprintOf(request) {
  return JSON.stringify(PLACE_ORDER_FIELDS.map((field) => [field, request[field]]));
}
