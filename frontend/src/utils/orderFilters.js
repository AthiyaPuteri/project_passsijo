import { parsePageParam } from './pageParam.js';

/** The statuses of the contract (schema Order.status): the only values `GET /orders?status=` is documented to take. */
export const FILTER_STATUSES = Object.freeze(['QUEUED', 'PENDING_ACK', 'WORKING', 'PARTIALLY_FILLED', 'FILLED', 'CANCELED', 'REJECTED', 'EXPIRED', 'UNKNOWN']);

/**
 * The filters of the order list as the ADDRESS holds them (Batch 11b): `?status=FILLED&page=2`. Only what the contract supports exists: one status (a value of the enum) and the page.
 * There is no side, instrument, date or "open/closed" filter (the contract has none), so none is read from the address.
 *
 * A status that is not one of the enum is IGNORED, and said to be (`invalidStatus`): the list is then not filtered, and the screen says the address had a filter it does not know,
 * instead of showing everything as if it had been honoured. The match is exact (case-sensitive, no trimming): "filled", " FILLED" and "FILLED,WORKING" are not statuses.
 *
 * @param {URLSearchParams} params
 * @returns {{ status: string | null, page: number, invalidStatus: boolean }}
 */
export function parseOrderFilters(params) {
  const raw = params.get('status');
  const known = raw !== null && FILTER_STATUSES.includes(raw);
  return { status: known ? raw : null, page: parsePageParam(params.get('page')), invalidStatus: raw !== null && !known };
}

/** The address for a filter: nothing for "no status" and page 1, so the clean list has the clean address. */
export function orderFilterSearch({ status = null, page = 1 } = {}) {
  const params = {};
  if (status !== null && FILTER_STATUSES.includes(status)) params.status = status;
  if (Number.isSafeInteger(page) && page > 1) params.page = String(page);
  return params;
}
