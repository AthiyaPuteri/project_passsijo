/**
 * Pure builders for the order detail: the checked answer (utils/orderContract.js, normalizeOrderDetail) becomes what the cards draw. Nothing is calculated or invented: a fill's value and fee,
 * and the amount held when the order was sent, are not in the contract.
 */

/** The words for the event types of the contract (schema OrderDetail). */
const EVENT_TEXT = new Map([
  ['SUBMITTED', 'Order dikirim'],
  ['QUEUED', 'Masuk antrean, menunggu sesi pasar'],
  ['DISPATCHED', 'Diteruskan ke pasar simulasi'],
  ['ACK', 'Diterima pasar simulasi'],
  ['PARTIAL_FILL', 'Terisi sebagian'],
  ['FILL', 'Terisi penuh'],
  ['CANCEL_REQUESTED', 'Pembatalan diminta'],
  ['CANCEL_CONFIRMED', 'Pembatalan dikonfirmasi'],
  ['CANCEL_REJECTED', 'Pembatalan ditolak'],
  ['REJECTED', 'Order ditolak'],
  ['EXPIRED', 'Order kedaluwarsa'],
  ['STATUS_UNCERTAIN', 'Status order belum pasti'],
  ['STATUS_RECONCILED', 'Status order sudah dipastikan'],
]);

/**
 * What the order holds NOW: money for a buy, shares for a sell. Only an ACTIVE reservation holds something: the amounts of a RELEASED one are the last recorded ones, so they are not shown as held.
 * No reservation in the answer (`undefined`) is "not available"; `null` is the server saying that nothing is held.
 */
export function buildFunds({ side, reservation }) {
  if (reservation === undefined) return null;
  const active = reservation?.status === 'ACTIVE';
  if (side === 'SELL') return { remainingShares: active ? reservation.reservedQuantity : 0, released: !active };
  return { remaining: active ? reservation.reservedCash : '0.00', released: !active };
}

export function buildFills(fills) {
  if (!fills) return null;
  return fills.map((fill) => ({ id: fill.fillId, executedAt: fill.executedAt, quantity: fill.quantity, price: fill.price, value: null, fee: null }));
}

/** Newest first, by the server's sequence. An event type that is not in the contract is said to be another event, never taken for one that is. */
export function buildEvents(events) {
  if (!events) return null;
  return [...events].sort((a, b) => b.sequenceNo - a.sequenceNo).map((event) => ({ id: event.sequenceNo, occurredAt: event.occurredAt, text: EVENT_TEXT.get(event.eventType) ?? 'Kejadian lain pada order' }));
}
