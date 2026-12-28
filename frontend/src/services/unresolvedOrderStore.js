import { isIdempotencyKey } from '../utils/idempotencyKey.js';
import { isValidId } from '../utils/identifiers.js';
import { isPlaceOrderRequest } from '../utils/placeOrderContract.js';

/**
 * The orders that were sent and have no answer yet, kept in this TAB (sessionStorage) so a reload does not lose them (SUB-04). Without it a customer who reloads after a lost answer has no handle on the order that may
 * exist, and sending it again would make a second one.
 *
 * A record is what is needed to ask the server about ONE order: its Idempotency-Key, the request, the symbol shown to the customer, who it belongs to, and WHEN it was noted (`savedAt`, Batch 17b-PM). No token, no name, no
 * balance. It is written before the order is sent and removed as soon as the outcome is known. It belongs to one user: when another user signs in to the same tab, the records of everybody else are removed, never shown.
 *
 * Bounds (Batch 17b-PM):
 *  - LIFETIME. A record older than UNRESOLVED_MAX_AGE_MS is EXPIRED: a look removes it and says it expired, it is never restored, and nothing is ever sent for it (no POST, no resend: an expired record has no key any more). This
 *    is a LOCAL bound on how long this tab keeps a handle. It is NOT a statement about how long the server keeps a receipt (the contract does not say: SUB-02); once a record has expired the customer is pointed at the order
 *    list of the server, which is the place that says what exists. A `savedAt` that lies in the future is treated as expired too (a clock that went back must not make a record immortal).
 *  - SAVE FAILURE. `save` answers whether the record was kept. The caller must not assume it was: see useOrderSubmission.js and submissionController.js, which say so to the customer.
 *  - SIGN-OUT. `clear` forgets every record (an explicit sign-out clears what this tab remembered about unresolved orders: useOrderSubmission.js calls it).
 *
 * What it does not cover: closing the tab, another tab or another device (sessionStorage is per tab: the order list of the server is the place to look then), and a browser that refuses storage (the order is still sent; only the
 * reload protection is missing). A record that can not be read is dropped, never repaired.
 *
 * Virtual top-ups and withdrawals keep the same kind of note under a name of their own (`storageKey`, `isRequest`; features/funding/useTransfer.js). The list to look in is then the history of the run.
 */
export const UNRESOLVED_ORDERS_KEY = 'bions:orders:unresolved';
export const UNRESOLVED_TRANSFERS_KEY = 'bions:transfers:unresolved';
/** A local bound: how long this tab keeps the handle on an order without an answer. Six hours. */
export const UNRESOLVED_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const MAX_LABEL = 40;

const plain = ({ key, request, label, userId }) => ({ key, request, label, userId });

/**
 * @param {() => Storage | null} [getStorage]
 * @param {{ now?: () => number, storageKey?: string, isRequest?: (value: unknown) => boolean }} [options] the clock (tests give a fake one); where the notes are kept and what a request in them is (orders when left out)
 */
export function createUnresolvedOrderStore(getStorage = () => globalThis.sessionStorage, { now = () => Date.now(), storageKey = UNRESOLVED_ORDERS_KEY, isRequest = isPlaceOrderRequest } = {}) {
  const isRecord = (value) => value !== null && typeof value === 'object' && isIdempotencyKey(value.key) && isRequest(value.request) && isValidId(value.userId)
    && typeof value.label === 'string' && value.label.length <= MAX_LABEL && Number.isFinite(value.savedAt);
  const expired = (record) => {
    const age = now() - record.savedAt;
    return age < 0 || age > UNRESOLVED_MAX_AGE_MS;
  };
  function read() {
    try {
      const list = JSON.parse(getStorage().getItem(storageKey) ?? '[]');
      return Array.isArray(list) ? list.filter(isRecord) : [];
    } catch {
      return [];
    }
  }
  function write(records) {
    try {
      if (records.length === 0) getStorage().removeItem(storageKey);
      else getStorage().setItem(storageKey, JSON.stringify(records));
      return true;
    } catch {
      return false;
    }
  }

  const store = {
    /** @param {{ key: string, request: object, label: string, userId: number }} record @returns {boolean} whether it was kept: `false` means a reload will NOT find it */
    save({ key, request, label, userId }) {
      const record = { key, request, label, userId, savedAt: now() };
      return isRecord(record) && write([...read().filter((item) => item.key !== key), record]);
    },
    remove(key) {
      write(read().filter((item) => item.key !== key));
    },
    /** Forgets every record (an explicit sign-out). */
    clear() {
      write([]);
    },
    /**
     * The unresolved order of this user in this account and run, and the one that EXPIRED, if any. Records of other users and expired records are removed here.
     * @returns {{ record: { key: string, request: object, label: string, userId: number } | null, expired: { key: string, label: string } | null }}
     */
    lookup({ userId, accountId, runId }) {
      const all = read();
      const own = all.filter((item) => item.userId === userId);
      const alive = own.filter((item) => !expired(item));
      if (alive.length !== all.length) write(alive);
      const here = (item) => item.request.accountId === accountId && item.request.paperRunId === runId;
      const record = alive.find(here) ?? null;
      const gone = own.find((item) => expired(item) && here(item)) ?? null;
      return { record: record === null ? null : plain(record), expired: gone === null ? null : { key: gone.key, label: gone.label } };
    },
    /** The unresolved order of this user in this account and run, or null (see `lookup`). */
    find(context) {
      return store.lookup(context).record;
    },
  };
  return Object.freeze(store);
}
