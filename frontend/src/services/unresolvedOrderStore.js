import { isIdempotencyKey } from '../utils/idempotencyKey.js';
import { isValidId } from '../utils/identifiers.js';
import { isPlaceOrderRequest } from '../utils/placeOrderContract.js';

/**
 * The orders that were sent and have no answer yet, kept in this TAB (sessionStorage) so a reload does not lose them (SUB-04). Without it a customer who reloads after a lost answer has no handle on the order that may
 * exist, and sending it again would make a second one.
 *
 * A record is what is needed to ask the server about ONE order: its Idempotency-Key, the request, the symbol shown to the customer, and who it belongs to. No token, no name, no balance. It is written before the order
 * is sent and removed as soon as the outcome is known. It belongs to one user: when another user signs in to the same tab, the records of everybody else are removed, never shown.
 *
 * What it does not cover: closing the tab, another tab or another device (the order list of the server is the place to look then), and a browser that refuses storage (the order is still sent; only the reload protection is missing).
 * A record that can not be read is dropped, never repaired.
 */
export const UNRESOLVED_ORDERS_KEY = 'bions:orders:unresolved';
const MAX_LABEL = 40;

const isRecord = (value) => value !== null && typeof value === 'object' && isIdempotencyKey(value.key) && isPlaceOrderRequest(value.request) && isValidId(value.userId)
  && typeof value.label === 'string' && value.label.length <= MAX_LABEL;

export function createUnresolvedOrderStore(getStorage = () => globalThis.sessionStorage) {
  function read() {
    try {
      const list = JSON.parse(getStorage().getItem(UNRESOLVED_ORDERS_KEY) ?? '[]');
      return Array.isArray(list) ? list.filter(isRecord) : [];
    } catch {
      return [];
    }
  }
  function write(records) {
    try {
      if (records.length === 0) getStorage().removeItem(UNRESOLVED_ORDERS_KEY);
      else getStorage().setItem(UNRESOLVED_ORDERS_KEY, JSON.stringify(records));
      return true;
    } catch {
      return false;
    }
  }

  return Object.freeze({
    /** @param {{ key: string, request: object, label: string, userId: number }} record @returns {boolean} whether it was kept */
    save({ key, request, label, userId }) {
      const record = { key, request, label, userId };
      return isRecord(record) && write([...read().filter((item) => item.key !== key), record]);
    },
    remove(key) {
      write(read().filter((item) => item.key !== key));
    },
    /** The unresolved order of this user in this account and run, or null. Records of other users are removed here. */
    find({ userId, accountId, runId }) {
      const all = read();
      const own = all.filter((item) => item.userId === userId);
      if (own.length !== all.length) write(own);
      return own.find((item) => item.request.accountId === accountId && item.request.paperRunId === runId) ?? null;
    },
  });
}
