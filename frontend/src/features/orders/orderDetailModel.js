/**
 * Pure builders for the order detail: the checked answer (utils/orderContract.js, normalizeOrderDetail) becomes what the cards draw. Nothing is invented:
 * the amounts and totals are the server's; only the fee lines of the fills are added up per kind.
 */

/** The words for the event types of the contract (schema OrderDetail). */
import { translate } from '../../i18n/translate.js';
import { minorToMoney, moneyToMinor } from '../../utils/money.js';
import { ORDERS_MESSAGES } from './messages.js';

/** The event types that have words of their own (messages.js `event.<TYPE>`). */
const EVENT_TYPES = new Set(['SUBMITTED', 'QUEUED', 'DISPATCHED', 'ACK', 'PARTIAL_FILL', 'FILL', 'CANCEL_REQUESTED', 'CANCEL_CONFIRMED', 'CANCEL_REJECTED', 'REJECTED', 'EXPIRED', 'STATUS_UNCERTAIN', 'STATUS_RECONCILED']);

/**
 * What the order holds NOW: money for a buy, shares for a sell. Only an ACTIVE reservation holds something: the amounts of a RELEASED one are the last recorded ones, so they are not shown as held.
 * No reservation in the answer (`undefined`) is "not available"; `null` is the server saying that nothing is held.
 */
export function buildFunds({ side, reservation }) {
  if (reservation === undefined) return null;
  const active = reservation?.status === 'ACTIVE';
  if (side === 'SELL') return { heldShares: reservation?.initialQuantity, remainingShares: active ? reservation.reservedQuantity : 0, released: !active };
  return { held: reservation?.initialCash, remaining: active ? reservation.reservedCash : '0.00', released: !active };
}

export function buildFills(fills) {
  if (!fills) return null;
  return fills.map((fill) => ({ id: fill.fillId, executedAt: fill.executedAt, quantity: fill.quantity, price: fill.price, value: fill.value, fees: fill.fees, settlement: fill.settlement }));
}

/** The totals under the fills, with the fees added up per kind (broker, exchange, tax). null without fills. */
export function buildFillTotals({ side, fills, fillSummary }) {
  if (!fills || fills.length === 0 || !fillSummary) return null;
  const sums = new Map();
  for (const { code, amount } of fills.flatMap((fill) => fill.charges)) {
    const kind = ['BROKER', 'EXCHANGE', 'TAX'].includes(code) ? code : 'OTHER';
    sums.set(kind, (sums.get(kind) ?? 0n) + moneyToMinor(amount));
  }
  return { side, ...fillSummary, charges: [...sums].map(([kind, sum]) => ({ kind, amount: minorToMoney(sum) })) };
}

/** Newest first, by the server's sequence. An event type that is not in the contract is said to be another event, never taken for one that is. */
export function buildEvents(events, language = 'id') {
  if (!events) return null;
  const textOf = (type) => translate(ORDERS_MESSAGES, language, EVENT_TYPES.has(type) ? `event.${type}` : 'event.other');
  return [...events].sort((a, b) => b.sequenceNo - a.sequenceNo).map((event) => ({ id: event.sequenceNo, occurredAt: event.occurredAt, text: textOf(event.eventType) }));
}
