/**
 * How an order status is shown (Batch 11a). The statuses are the ones of the contract (backend/docs/openapi.yaml, schema Order: QUEUED, PENDING_ACK, WORKING, PARTIALLY_FILLED,
 * FILLED, CANCELED, REJECTED, EXPIRED, UNKNOWN). Every status has a WORD (a status is never told by colour alone) and a tone of the design system.
 *
 * CANCELED is "Dibatalkan", always (Batch 11b review note): the status alone does not say whether anything was filled first. A fill is said elsewhere, from the order's filled
 * quantity (OrderDetailPage), never by renaming the status; PARTIALLY_FILLED, CANCELED with fills and CANCELED without fills are three different things and are not merged.
 *
 * A status that is not in the list is NOT an error and not a result: it is "Status belum dikenal", neutral, and it is never taken for a success (a filled order) or a failure
 * (a rejected one). UNKNOWN is the contract's own "the outcome is not certain yet" and is said so ("Hasil belum pasti"). This file only describes: it changes no order.
 */
export const ORDER_STATUSES = Object.freeze(['QUEUED', 'PENDING_ACK', 'WORKING', 'PARTIALLY_FILLED', 'FILLED', 'CANCELED', 'REJECTED', 'EXPIRED', 'UNKNOWN']);

const VIEWS = Object.freeze({
  PARTIALLY_FILLED: { label: 'Terisi sebagian', tone: 'aktif' },
  FILLED: { label: 'Terisi', tone: 'naik' },
  WORKING: { label: 'Menunggu', tone: 'menunggu' },
  QUEUED: { label: 'Dalam antrean', tone: 'menunggu' },
  PENDING_ACK: { label: 'Menunggu konfirmasi', tone: 'menunggu' },
  CANCELED: { label: 'Dibatalkan', tone: 'netral' },
  REJECTED: { label: 'Ditolak', tone: 'turun' },
  EXPIRED: { label: 'Kedaluwarsa', tone: 'netral' },
  UNKNOWN: { label: 'Hasil belum pasti', tone: 'menunggu' },
});

/**
 * The statuses in which an order is FINISHED and no longer changes: FILLED, CANCELED, REJECTED, EXPIRED. Source: the backend's own definition (FINAL_ORDER_STATES in
 * trading.rules.js: the cancel of such an order is refused with 409 ORDER_NOT_CANCELABLE) and the mock's TERMINAL_STATUSES, which has no transition out of them. The OpenAPI document
 * says "a finished order" but does not list them (docs/backend-dependencies.md ORD-19), so this is verified from the backend code, not from the contract. UNKNOWN is NOT among them:
 * it means the outcome is not known yet and the order may still resolve (to any status), so it is never "finished". A status that is not in the list is not finished either.
 */
const TERMINAL = new Set(['FILLED', 'CANCELED', 'REJECTED', 'EXPIRED']);

/** Whether the status is one of the finished ones. Anything else (open, UNKNOWN, a text this screen does not know, a non-text) is not. */
export function isTerminalOrderStatus(status) {
  return typeof status === 'string' && TERMINAL.has(status);
}

/** The statuses in which part of the order may still be open in the market (so "cancel the rest" would apply, in a later batch). UNKNOWN is not among them: it is not known. */
const OPEN = new Set(['QUEUED', 'PENDING_ACK', 'WORKING', 'PARTIALLY_FILLED']);

/**
 * @param {unknown} status the order's status as the server wrote it
 * @returns {{ label: string, tone: string, known: boolean, open: boolean, unsure: boolean, terminal: boolean }}
 */
export function describeOrderStatus(status) {
  const view = typeof status === 'string' && Object.hasOwn(VIEWS, status) ? VIEWS[status] : null;
  if (view === null) return { label: 'Status belum dikenal', tone: 'netral', known: false, open: false, unsure: true, terminal: false };
  return { label: view.label, tone: view.tone, known: true, open: OPEN.has(status), unsure: status === 'UNKNOWN', terminal: TERMINAL.has(status) };
}
