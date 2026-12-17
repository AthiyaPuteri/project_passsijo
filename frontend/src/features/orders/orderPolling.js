import { isTerminalOrderStatus } from './orderStatus.js';

/**
 * The polling of the order screens (Batch 11c). The interval is a CONFIGURATION choice, not a promise of the backend: FE guide §10.3 proposes five seconds "for an actively viewed
 * quote/order" and says these are "configuration choices, not execution promises". The wait counts from the END of one read to the start of the next (hooks/createPoller.js), and after
 * a failure it doubles per consecutive failure up to a cap (default eight times the interval) and returns to the interval after a success. Only tests change these numbers.
 */
export const ORDER_POLLING = { intervalMs: 5000, maxIntervalMs: 40_000 };

/**
 * Whether an order is still worth reading again: every status except the finished ones (FILLED, CANCELED, REJECTED, EXPIRED). UNKNOWN is read again (it may resolve), and so is a
 * status this screen does not know (the conservative choice: it is never taken for finished).
 */
export const shouldPollOrder = (status) => !isTerminalOrderStatus(status);

/** Whether a page of the list is worth reading again: at least one of its orders is not finished. A page whose orders are all finished (or an empty page) is left alone. */
export const shouldPollPage = (orders) => Array.isArray(orders) && orders.some((order) => shouldPollOrder(order.status));
