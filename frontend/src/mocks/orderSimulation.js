import { MOCK_NOW } from './data/anchor.js';
import { ORDER_STATUSES, findOrder, orders } from './data/orders.js';

/**
 * A light, deterministic simulation of how an order moves through its states.
 *
 * THIS IS A SIMULATION OF THE API'S ANSWERS ONLY. It is not a matching engine: it does not look at prices,
 * does not touch cash, positions or performance, and nothing in it is random.
 *
 * How it works
 * - Each order that should move has a PLAN: a list of steps `{ afterMs, to, ... }`. `afterMs` is the time since
 *   the simulation started. The state of an order at any moment is a pure function of its plan and the elapsed
 *   time, so the same elapsed time always gives the same order, and nothing is mutated (no hidden timers).
 * - A plan is checked when it is created: every step must be an allowed transition (table below), times must
 *   increase, and the filled quantity must make sense. A terminal order can not have a plan.
 * - "Now" comes from a clock that tests replace, so time is fully controllable.
 * - Nothing here retries anything.
 *
 * The transition table follows BE guide §9.5. ASUMSI: UNKNOWN can be resolved to any working or final state by
 * reconciliation (the guide says "a supported state established by reconciliation").
 */

export const TERMINAL_STATUSES = Object.freeze(['FILLED', 'CANCELED', 'REJECTED', 'EXPIRED']);

export const ALLOWED_TRANSITIONS = Object.freeze({
  QUEUED: ['PENDING_ACK', 'REJECTED', 'CANCELED', 'EXPIRED'],
  PENDING_ACK: ['WORKING', 'REJECTED', 'UNKNOWN'],
  WORKING: ['PARTIALLY_FILLED', 'FILLED', 'CANCELED', 'EXPIRED', 'UNKNOWN'],
  PARTIALLY_FILLED: ['PARTIALLY_FILLED', 'FILLED', 'CANCELED', 'EXPIRED', 'UNKNOWN'],
  UNKNOWN: ['WORKING', 'PARTIALLY_FILLED', 'FILLED', 'CANCELED', 'REJECTED', 'EXPIRED'],
  FILLED: [],
  CANCELED: [],
  REJECTED: [],
  EXPIRED: [],
});

// ASUMSI: invented reason codes for orders that end because of the simulation.
const DEFAULT_REASONS = Object.freeze({ REJECTED: 'REJECTED_BY_SIMULATOR', CANCELED: 'USER_CANCELED', EXPIRED: 'DAY_EXPIRED' });

/**
 * Plans of the seeded open orders (ids of data/orders.js). Times are since the simulation started.
 *   7  PARTIALLY_FILLED -> FILLED
 *   8  WORKING          -> PARTIALLY_FILLED -> FILLED
 *   9  PENDING_ACK      -> REJECTED
 *   10 QUEUED           -> PENDING_ACK -> WORKING
 *   11 UNKNOWN stays UNKNOWN: it only changes by reconciliation, never because time passed
 * Orders in a terminal state have no plan.
 */
export const DEFAULT_ORDER_PLANS = Object.freeze({
  7: [{ afterMs: 6_000, to: 'FILLED', filledQuantity: 500 }],
  8: [
    { afterMs: 5_000, to: 'PARTIALLY_FILLED', filledQuantity: 100 },
    { afterMs: 10_000, to: 'FILLED', filledQuantity: 300 },
  ],
  9: [{ afterMs: 3_000, to: 'REJECTED' }],
  10: [
    { afterMs: 4_000, to: 'PENDING_ACK' },
    { afterMs: 7_000, to: 'WORKING' },
  ],
});

function isoAfter(ms) {
  return new Date(Date.parse(MOCK_NOW) + ms).toISOString().replace('.000Z', 'Z');
}

/**
 * Check a plan against the order it belongs to.
 * @param {object} order the order at the start of the simulation
 * @param {Array<{ afterMs: number, to: string, filledQuantity?: number, terminalReasonCode?: string }>} steps
 * @throws {RangeError} when a step is not allowed
 */
export function validatePlan(order, steps) {
  if (!Array.isArray(steps)) throw new RangeError(`Order ${order.orderId}: a plan must be a list of steps.`);
  let status = order.status;
  let filled = order.filledQuantity;
  let previousTime = -1;

  for (const [index, step] of steps.entries()) {
    const where = `Order ${order.orderId}, step ${index + 1}`;
    if (!Number.isInteger(step.afterMs) || step.afterMs < 0) throw new RangeError(`${where}: afterMs must be a whole number of at least 0.`);
    if (step.afterMs <= previousTime) throw new RangeError(`${where}: afterMs must be greater than the previous step.`);
    if (!ORDER_STATUSES.includes(step.to)) throw new RangeError(`${where}: "${step.to}" is not an order status.`);
    if (!ALLOWED_TRANSITIONS[status].includes(step.to)) throw new RangeError(`${where}: ${status} can not move to ${step.to}.`);

    const nextFilled = step.filledQuantity ?? (step.to === 'FILLED' ? order.quantity : filled);
    if (!Number.isInteger(nextFilled) || nextFilled < filled || nextFilled > order.quantity) {
      throw new RangeError(`${where}: filledQuantity must be a whole number between ${filled} and ${order.quantity}.`);
    }
    if (step.to === 'PARTIALLY_FILLED' && (nextFilled <= filled || nextFilled >= order.quantity)) {
      throw new RangeError(`${where}: PARTIALLY_FILLED needs a quantity above ${filled} and below ${order.quantity}.`);
    }
    if (step.to === 'FILLED' && nextFilled !== order.quantity) throw new RangeError(`${where}: FILLED needs the full quantity ${order.quantity}.`);

    status = step.to;
    filled = nextFilled;
    previousTime = step.afterMs;
  }
}

/**
 * The order after all steps of its plan that are due at `elapsedMs`. Pure: the input is not changed.
 * Every step increases `version` by one (the contract: every transition increments the order version).
 */
export function applyPlan(order, steps, elapsedMs) {
  const result = { ...order };
  if (!Number.isFinite(elapsedMs)) return result;

  for (const step of steps) {
    if (step.afterMs > elapsedMs) break;
    result.status = step.to;
    result.version += 1;
    result.filledQuantity = step.filledQuantity ?? (step.to === 'FILLED' ? order.quantity : result.filledQuantity);
    if (step.to === 'PENDING_ACK' && result.submittedAt === null) result.submittedAt = isoAfter(step.afterMs);
    if (step.to === 'CANCELED' && result.cancelRequestedAt === null) result.cancelRequestedAt = isoAfter(step.afterMs);
    if (step.to in DEFAULT_REASONS) result.terminalReasonCode = step.terminalReasonCode ?? DEFAULT_REASONS[step.to];
  }
  return result;
}

function compile(plans) {
  const compiled = new Map();
  for (const [key, steps] of Object.entries(plans)) {
    const order = findOrder(Number(key));
    if (!order) throw new RangeError(`A plan refers to order ${key}, which does not exist.`);
    validatePlan(order, steps);
    if (steps.length > 0) compiled.set(order.orderId, steps);
  }
  return compiled;
}

let state = null;

/**
 * Start (or restart) the simulation.
 * @param {object} [options]
 * @param {() => number} [options.now] the clock, in milliseconds (replace it in tests)
 * @param {Record<number, Array<object>>} [options.plans] plans by order id
 */
export function resetOrderSimulation({ now = () => Date.now(), plans = DEFAULT_ORDER_PLANS } = {}) {
  state = { now, origin: now(), plans: compile(plans) };
}

function current() {
  if (state === null) resetOrderSimulation();
  return state;
}

/** Milliseconds since the simulation started (never negative). */
export function elapsedMs() {
  const { now, origin } = current();
  return Math.max(0, now() - origin);
}

/** One order as the API would show it now. */
export function simulateOrder(order) {
  const steps = current().plans.get(order.orderId);
  return steps ? applyPlan(order, steps, elapsedMs()) : { ...order };
}

/** All orders as the API would show them now. */
export function simulatedOrders(list = orders) {
  return list.map(simulateOrder);
}
