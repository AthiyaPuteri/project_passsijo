import { isValidBusinessDate, jakartaDay, parseUtcInstant } from './dates.js';
import { isValidId } from './identifiers.js';
import { isCanonicalMoney, moneyToMinor } from './money.js';

/**
 * Pure helpers that turn the untrusted answers of the order endpoints into small, checked shapes (Batch 11b).
 * Source of the contract: backend/docs/openapi.yaml (read only), schema Order, GET /orders and GET /orders/{orderId}. Anything the contract does not give is dropped; a field that
 * must be there but is missing or of the wrong kind makes the whole answer unreadable (TypeError), never a guess. Money stays a canonical string; a nullable field stays null.
 *
 * Two different questions are kept apart:
 *   the CONTRACT   an order is well formed: ids, side, a positive whole quantity, a filled quantity from 0 to the quantity, a price, instants. A value that contradicts another
 *                  (filled above ordered) is NOT corrected: the answer is refused.
 *   the PRESENTATION   what to say for a status the contract does not list. The status is kept as the text the server wrote (any non-empty text); features/orders/orderStatus.js
 *                  decides the words, so one new status can never make the whole list unreadable (and an unknown status is never taken for a success or a failure).
 *
 * Not taken on purpose: `client_order_key`-like internals. The history, reservation and fills belong to the detail answer only (schema OrderDetail): normalizeOrderDetail reads them,
 * normalizeOrder drops them. `terminalReasonCode` is kept (a code, never shown as it is).
 *
 * No React, no store, no network.
 */

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const MAX_PAGE_SIZE = 100;
const SIDES = ['BUY', 'SELL'];

function fail(message) {
  throw new TypeError(`Invalid order data: ${message}`);
}

function object(value, name) {
  if (!isObject(value)) fail(`${name} must be an object`);
  return value;
}

function id(value, name) {
  if (isValidId(value)) return value;
  return fail(`${name} must be a positive whole number`);
}

function text(value, name, max = 40) {
  if (typeof value !== 'string' || value.length === 0 || value.length > max) fail(`${name} must be text`);
  return value;
}

function nullableText(value, name, max = 80) {
  if (value === null || value === undefined) return null;
  return text(value, name, max);
}

function instant(value, name) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || parseUtcInstant(value) === null) fail(`${name} must be a UTC instant`);
  return value;
}

/** One Order (list item or single route). */
export function normalizeOrder(item) {
  const order = object(item, 'order');
  if (!SIDES.includes(order.side)) fail('side must be BUY or SELL');
  if (!Number.isSafeInteger(order.quantity) || order.quantity < 1) fail('quantity must be a positive whole number');
  if (!isCanonicalMoney(order.limitPrice)) fail('limitPrice must be money');

  let filledQuantity = null;
  if (order.filledQuantity !== null && order.filledQuantity !== undefined) {
    if (!Number.isSafeInteger(order.filledQuantity) || order.filledQuantity < 0) fail('filledQuantity must be a whole number');
    if (order.filledQuantity > order.quantity) fail('filledQuantity is above quantity'); // a contradiction is refused, not corrected
    filledQuantity = order.filledQuantity;
  }
  let version = null;
  if (order.version !== null && order.version !== undefined) {
    if (!Number.isSafeInteger(order.version) || order.version < 0) fail('version must be a whole number');
    version = order.version;
  }
  let sessionDate = null;
  if (order.sessionDate !== null && order.sessionDate !== undefined) {
    if (typeof order.sessionDate !== 'string' || !isValidBusinessDate(order.sessionDate)) fail('sessionDate must be a business date');
    sessionDate = order.sessionDate;
  }
  const submittedAt = instant(order.submittedAt, 'submittedAt');
  const queuedAt = instant(order.queuedAt, 'queuedAt');
  return {
    orderId: id(order.orderId, 'orderId'),
    accountId: id(order.accountId, 'accountId'),
    paperRunId: id(order.paperRunId, 'paperRunId'),
    instrumentId: id(order.instrumentId, 'instrumentId'),
    symbol: text(order.symbol, 'symbol'),
    side: order.side,
    orderType: nullableText(order.orderType, 'orderType'),
    timeInForce: nullableText(order.timeInForce, 'timeInForce'),
    quantity: order.quantity,
    filledQuantity,
    limitPrice: order.limitPrice,
    status: text(order.status, 'status'), // any text: the words for an unlisted status are the presentation's (orderStatus.js)
    version,
    sessionDate,
    expiresAt: instant(order.expiresAt, 'expiresAt'),
    submittedAt,
    queuedAt,
    // The time the list shows: when it was sent, else when it was queued; null when neither exists (never a made-up time).
    placedAt: submittedAt ?? queuedAt,
    cancelRequestedAt: instant(order.cancelRequestedAt, 'cancelRequestedAt'),
    terminalReasonCode: nullableText(order.terminalReasonCode, 'terminalReasonCode'),
  };
}

/** How many orders each tab of the list holds, whatever the filter. null when the server gave none. */
function countsOf(value) {
  if (value === undefined || value === null) return null;
  const counts = object(value, 'counts');
  return Object.fromEntries(['all', 'open', 'finished'].map((name) => [name, wholeNumber(counts[name], `counts.${name}`, 0)]));
}

function listOf(value, name, read) {
  if (value === undefined) return null; // not given: "not available", never "none"
  if (!Array.isArray(value)) fail(`${name} must be a list`);
  return value.map((item) => read(object(item, name)));
}

function wholeNumber(value, name, min) {
  if (!Number.isSafeInteger(value) || value < min) fail(`${name} must be a whole number of at least ${min}`);
  return value;
}

function requiredInstant(value, name) {
  return instant(value, name) ?? fail(`${name} is missing`);
}

const positiveMoney = (value, name) => (isCanonicalMoney(value) && !value.startsWith('-') ? value : fail(`${name} must be money`));

function reservationOf(value) {
  if (value === undefined) return undefined; // not given
  if (value === null) return null; // the server says: this order holds nothing
  const data = object(value, 'reservation');
  if (data.status !== 'ACTIVE' && data.status !== 'RELEASED') fail('a reservation is ACTIVE or RELEASED');
  return {
    status: data.status,
    reservedCash: positiveMoney(data.reservedCash, 'reservedCash'),
    reservedQuantity: wholeNumber(data.reservedQuantity, 'reservedQuantity', 0),
    initialCash: positiveMoney(data.initialReservedCash, 'initialReservedCash'),
    initialQuantity: wholeNumber(data.initialReservedQuantity, 'initialReservedQuantity', 0),
  };
}

/** The T+2 settlement of a fill: its state and the day it settled, or is due. null = the server has none for this fill. */
function settlementOf(value) {
  if (value === undefined || value === null) return null;
  const data = object(value, 'settlement');
  if (!['PENDING', 'SETTLED', 'FAILED'].includes(data.status)) fail('a settlement is PENDING, SETTLED or FAILED');
  if (typeof data.dueDate !== 'string' || !isValidBusinessDate(data.dueDate)) fail('dueDate must be a business date');
  const settledAt = instant(data.settledAt, 'settledAt');
  return { status: data.status, date: settledAt === null ? data.dueDate : jakartaDay(settledAt) };
}

/** The totals of the fills, as the server adds them up. null when the server gave none. */
function fillSummaryOf(value) {
  if (value === undefined || value === null) return null;
  const data = object(value, 'fillSummary');
  return {
    averagePrice: data.averagePrice === null ? null : positiveMoney(data.averagePrice, 'averagePrice'),
    fees: positiveMoney(data.fees, 'summary fees'),
    netAmount: isCanonicalMoney(data.netAmount) ? data.netAmount : fail('netAmount must be money'), // a sale worth less than its fees pays out less than nothing
  };
}

/**
 * GET /orders/{orderId} (schema OrderDetail): the Order plus what it holds, its fills and its history. A part the answer does not carry is `undefined` (reservation) or null (lists), so the
 * screen says "not available" instead of "none". An event type the contract does not list is kept as text; orderDetailModel.js words it neutrally.
 */
export function normalizeOrderDetail(body) {
  const order = normalizeOrder(body);
  const fills = listOf(body.fills, 'fills', (fill) => ({
    fillId: id(fill.fillId, 'fillId'),
    quantity: wholeNumber(fill.quantity, 'fill quantity', 1),
    price: positiveMoney(fill.price, 'fill price'),
    executedAt: requiredInstant(fill.executedAt, 'executedAt'),
    value: positiveMoney(fill.value, 'fill value'),
    fees: positiveMoney(fill.fees, 'fill fees'),
    charges: (listOf(fill.charges, 'charges', (charge) => ({ code: text(charge.code, 'charge code'), amount: positiveMoney(charge.amount, 'charge amount') })) ?? []),
    settlement: settlementOf(fill.settlement),
  }));
  const events = listOf(body.events, 'events', (event) => ({
    sequenceNo: wholeNumber(event.sequenceNo, 'sequenceNo', 1),
    eventType: text(event.eventType, 'eventType'),
    occurredAt: requiredInstant(event.occurredAt, 'occurredAt'),
  }));
  if (fills && new Set(fills.map((fill) => fill.fillId)).size !== fills.length) fail('a fill is listed twice');
  if (events && new Set(events.map((event) => event.sequenceNo)).size !== events.length) fail('an event is listed twice');
  return { ...order, reservation: reservationOf(body.reservation), fills, fillSummary: fillSummaryOf(body.fillSummary), events };
}

/**
 * The 201 answer of POST /orders (Batch 14b; OpenAPI: Order plus `reservedCash` (Money), `reservedQuantity` (integer), `estimatedFees` (string or null) and `createdAt`). Everything normalizeOrder demands; the four extra fields are checked when given.
 * `estimatedFees` stays null when it is null (a SELL has none): null is never turned into zero. `reservedCash` "0.00" is a real amount (a SELL reserves shares, not cash), not "unknown". An answer that is not
 * well formed throws TypeError: the caller must then treat the order as UNCERTAIN (the server answered 201, so it may well exist), never as failed.
 */
export function normalizePlacedOrder(body) {
  const order = normalizeOrder(body);
  // The four extra fields are not listed as required by the OpenAPI, so a missing one is "not given" (null), never zero and never a reason to doubt an order whose identity is verified. A present one must be well formed.
  const given = (value) => value !== undefined && value !== null;
  if (given(body.reservedCash) && (!isCanonicalMoney(body.reservedCash) || body.reservedCash.startsWith('-'))) fail('reservedCash must be money');
  if (given(body.reservedQuantity) && (!Number.isSafeInteger(body.reservedQuantity) || body.reservedQuantity < 0)) fail('reservedQuantity must be a whole number');
  if (given(body.estimatedFees) && (!isCanonicalMoney(body.estimatedFees) || body.estimatedFees.startsWith('-'))) fail('estimatedFees must be money or null');
  if (given(body.createdAt) && (typeof body.createdAt !== 'string' || parseUtcInstant(body.createdAt) === null)) fail('createdAt must be a UTC instant');
  return {
    ...order,
    reservedCash: given(body.reservedCash) ? body.reservedCash : null,
    reservedQuantity: given(body.reservedQuantity) ? body.reservedQuantity : null,
    estimatedFees: given(body.estimatedFees) ? body.estimatedFees : null,
    createdAt: given(body.createdAt) ? body.createdAt : null,
  };
}

const FIRST_STATUSES = ['PENDING_ACK', 'QUEUED'];

/**
 * GET /orders/estimate (schema OrderEstimate): what an order would cost and the rules it meets now. Every figure is the server's; the only check made here is that they agree with each other
 * (value plus fees for a BUY, value minus fees for a SELL): an answer that contradicts itself is refused, not corrected.
 */
export function normalizeOrderEstimate(body) {
  const data = object(body, 'estimate');
  if (!SIDES.includes(data.side)) fail('side must be BUY or SELL');
  if (!FIRST_STATUSES.includes(data.firstStatus)) fail('firstStatus is not a known value');
  if (typeof data.sessionDate !== 'string' || !isValidBusinessDate(data.sessionDate)) fail('sessionDate must be a business date');
  const [grossValue, estimatedFees, estimatedTotal, priceStep, referencePrice, lowerLimit, upperLimit, limitPrice] = ['grossValue', 'estimatedFees', 'estimatedTotal', 'priceStep', 'referencePrice', 'lowerLimit', 'upperLimit', 'limitPrice']
    .map((name) => positiveMoney(data[name], name));
  const [gross, fees, total] = [grossValue, estimatedFees, estimatedTotal].map(moneyToMinor);
  if (total !== (data.side === 'BUY' ? gross + fees : gross - fees)) fail('the total does not agree with the value and the fees');
  return {
    accountId: id(data.accountId, 'accountId'),
    paperRunId: id(data.paperRunId, 'paperRunId'),
    instrumentId: id(data.instrumentId, 'instrumentId'),
    symbol: text(data.symbol, 'symbol'),
    side: data.side,
    quantity: wholeNumber(data.quantity, 'quantity', 1),
    limitPrice,
    grossValue,
    estimatedFees,
    estimatedTotal,
    priceStep,
    referencePrice,
    lowerLimit,
    upperLimit,
    firstStatus: data.firstStatus,
    sessionDate: data.sessionDate,
    expiresAt: requiredInstant(data.expiresAt, 'expiresAt'),
    asOf: requiredInstant(data.asOf, 'asOf'),
  };
}

/** GET /orders?... -> one page of orders, newest first, with the paging and the run the server answers for. */
export function normalizeOrderPage(body) {
  const data = object(body, 'order page');
  if (!Array.isArray(data.data)) fail('data must be a list');
  if (!Number.isSafeInteger(data.page) || data.page < 1) fail('page must be a whole number of at least 1');
  if (!Number.isSafeInteger(data.pageSize) || data.pageSize < 1 || data.pageSize > MAX_PAGE_SIZE) fail('pageSize must be a whole number from 1 to 100');
  if (!Number.isSafeInteger(data.total) || data.total < 0) fail('total must be a whole number');
  const orders = data.data.map(normalizeOrder);
  if (orders.length > data.pageSize) fail('a page holds more orders than pageSize');
  if (new Set(orders.map((order) => order.orderId)).size !== orders.length) fail('an order is listed twice');
  return { orders, page: data.page, pageSize: data.pageSize, total: data.total, paperRunId: id(data.paperRunId, 'paperRunId'), counts: countsOf(data.counts) };
}
