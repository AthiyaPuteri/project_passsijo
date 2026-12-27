import { parseUtcInstant } from '../utils/dates.js';
import { minorToMoney, moneyToMinor } from '../utils/money.js';
import { ILLUSTRATIVE_FILLS } from './data/orders.js';

/**
 * What GET /orders/{orderId} says beside the Order (schema OrderDetail): what the order holds, its fills and its history, made from the order as it reads at this moment, so they always agree with its status.
 * The ledger at the top of data/orders.js is the source of the amounts.
 * shortcut: only the fields this app reads (no marketCheck), add it when a screen shows it.
 * ASUMSI: of the fee of 0.15%, 0.03% goes to the exchange and 0.02% is tax; the rest is the broker's.
 */
const FEE_PER_TEN_THOUSAND = 15n;
const HOLDING = ['QUEUED', 'PENDING_ACK', 'WORKING', 'PARTIALLY_FILLED', 'UNKNOWN'];
const NOT_ACCEPTED = ['QUEUED', 'PENDING_ACK', 'REJECTED'];

const later = (instant, seconds) => new Date(parseUtcInstant(instant).getTime() + seconds * 1000).toISOString();

const share = (gross, perTenThousand) => (gross * perTenThousand + 5_000n) / 10_000n;
const feeOf = (gross) => share(gross, FEE_PER_TEN_THOUSAND);

function reservationOf(order) {
  const open = order.quantity - order.filledQuantity;
  const gross = moneyToMinor(order.limitPrice) * BigInt(open);
  const all = moneyToMinor(order.limitPrice) * BigInt(order.quantity);
  const buy = order.side === 'BUY';
  return {
    status: HOLDING.includes(order.status) ? 'ACTIVE' : 'RELEASED',
    reservedCash: buy ? minorToMoney(gross + feeOf(gross)) : '0.00',
    reservedQuantity: buy ? 0 : open,
    initialReservedCash: buy ? minorToMoney(all + feeOf(all)) : '0.00',
    initialReservedQuantity: buy ? 0 : order.quantity,
  };
}

function fillsOf(order) {
  let left = order.filledQuantity;
  return (ILLUSTRATIVE_FILLS[order.orderId] ?? []).filter((fill) => {
    left -= fill.quantity;
    return left >= 0;
  }).map((fill) => {
    const gross = moneyToMinor(fill.price) * BigInt(fill.quantity);
    const [fee, exchange, tax] = [feeOf(gross), share(gross, 3n), share(gross, 2n)];
    const charges = [['BROKER', fee - exchange - tax], ['EXCHANGE', exchange], ['TAX', tax]].map(([code, amount]) => ({ code, amount: minorToMoney(amount) }));
    return { ...fill, value: minorToMoney(gross), fees: minorToMoney(fee), charges };
  });
}

function summaryOf(order, fills) {
  const sum = (name) => fills.reduce((total, fill) => total + moneyToMinor(fill[name]), 0n);
  const quantity = fills.reduce((total, fill) => total + fill.quantity, 0);
  const [value, fees] = [sum('value'), sum('fees')];
  return {
    filledQuantity: quantity,
    averagePrice: quantity === 0 ? null : minorToMoney((2n * value + BigInt(quantity)) / (2n * BigInt(quantity))),
    filledValue: minorToMoney(value),
    fees: minorToMoney(fees),
    netAmount: minorToMoney(order.side === 'BUY' ? value + fees : value - fees),
  };
}

function eventsOf(order, fills) {
  const events = [];
  const add = (eventType, occurredAt) => events.push({ sequenceNo: events.length + 1, eventType, occurredAt });
  if (order.queuedAt) add('QUEUED', order.queuedAt);
  if (order.submittedAt) add('SUBMITTED', order.submittedAt);
  if (order.submittedAt && !NOT_ACCEPTED.includes(order.status)) add('ACK', later(order.submittedAt, 2));
  let filled = 0;
  for (const fill of fills) {
    filled += fill.quantity;
    add(filled === order.quantity ? 'FILL' : 'PARTIAL_FILL', fill.executedAt);
  }
  if (order.cancelRequestedAt) add('CANCEL_REQUESTED', order.cancelRequestedAt);
  if (order.status === 'CANCELED') add('CANCEL_CONFIRMED', later(order.cancelRequestedAt, 1));
  if (order.status === 'REJECTED') add('REJECTED', later(order.submittedAt, 2));
  if (order.status === 'EXPIRED') add('EXPIRED', order.expiresAt);
  if (order.status === 'UNKNOWN') add('STATUS_UNCERTAIN', later(order.submittedAt, 60));
  return events;
}

export function withDetail(order) {
  const fills = fillsOf(order);
  return { ...order, reservation: reservationOf(order), fills, fillSummary: summaryOf(order, fills), events: eventsOf(order, fills) };
}
