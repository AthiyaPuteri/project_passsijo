import { isTerminalOrderStatus } from '../orders/orderStatus.js';

/**
 * Which of two readings of the SAME order is newer (Batch 15b, finding CAN-08). Pure: no React, no store, no network, no clock.
 *
 * The problem: a read of the order that STARTED before a cancellation was confirmed can ARRIVE after it. If that old answer (the order, still open, at version 5) were drawn over the verified one (CANCELED, version 6), the screen would
 * say the cancelled order is open again. The order's `version` is in the contract (OpenAPI schema Order), so it can settle the question, but only under these rules:
 *  - both readings must be of the SAME order, account and run. A reading of another order, account or run is never merged (it says nothing about this one);
 *  - versions are compared ONLY when both are valid (whole numbers from 0). A missing version is never turned into 0, and never counted as older or newer: the readings are then NOT COMPARABLE;
 *  - a LOWER version than the one already known is old: it is refused, whatever its status;
 *  - the SAME version is the same reading: accepted only when it says the same thing (the same status and fills); a different status at the same version is a contradiction, not a newer reading;
 *  - a HIGHER version is newer and is accepted, EXCEPT that a FINISHED order is never reopened or changed into another finished state: that is a contradiction the screen must not hide (`conflict: true`), not a newer reading;
 *  - NOT COMPARABLE readings are accepted only if the order that is already known is NOT finished: a verified finished order is not replaced by a reading that can not be placed in time.
 *
 * The answer is only a verdict: the caller decides what to draw. Nothing here fetches, and nothing is invalidated or cleared (no global cache exists or is needed).
 * Wiring it into the order screens (useOrderDetail / the list) is NOT done in this batch: it is used by the cancellation controller, and the screens keep their behaviour unchanged.
 *
 * @param {object | null} known the verified order the screen already holds (normalized: orderContract.normalizeOrder), or null
 * @param {object} incoming the order that was just read (normalized)
 * @returns {{ accept: boolean, reason: string, comparable: boolean, conflict?: boolean, order: object | null }} `order` is the order the screen should hold after this reading
 */
export function reconcileOrder(known, incoming) {
  const valid = (order) => order !== null && typeof order === 'object' && Number.isSafeInteger(order.orderId);
  if (!valid(incoming)) return { accept: false, reason: 'INCOMING_NOT_AN_ORDER', comparable: false, order: valid(known) ? known : null };
  if (!valid(known)) return { accept: true, reason: 'NOTHING_KNOWN', comparable: false, order: incoming };
  if (known.orderId !== incoming.orderId) return { accept: false, reason: 'OTHER_ORDER', comparable: false, order: known };
  if (known.accountId !== incoming.accountId || known.paperRunId !== incoming.paperRunId) return { accept: false, reason: 'OTHER_CONTEXT', comparable: false, order: known };

  const knownFinished = isTerminalOrderStatus(known.status);
  const isVersion = (value) => Number.isSafeInteger(value) && value >= 0;
  if (!isVersion(known.version) || !isVersion(incoming.version)) {
    if (knownFinished && !(incoming.status === known.status && incoming.filledQuantity === known.filledQuantity)) return { accept: false, reason: 'NOT_COMPARABLE_KEEPS_FINISHED', comparable: false, order: known };
    return { accept: true, reason: 'NOT_COMPARABLE', comparable: false, order: incoming };
  }
  if (incoming.version < known.version) return { accept: false, reason: 'OLDER_VERSION', comparable: true, order: known };
  if (incoming.version === known.version) {
    const same = incoming.status === known.status && incoming.filledQuantity === known.filledQuantity;
    return same ? { accept: true, reason: 'SAME_VERSION', comparable: true, order: incoming } : { accept: false, reason: 'SAME_VERSION_DIFFERENT_STATE', comparable: true, conflict: true, order: known };
  }
  if (knownFinished && (incoming.status !== known.status || incoming.filledQuantity !== known.filledQuantity)) {
    return { accept: false, reason: 'FINISHED_ORDER_CHANGED', comparable: true, conflict: true, order: known };
  }
  return { accept: true, reason: 'NEWER_VERSION', comparable: true, order: incoming };
}
