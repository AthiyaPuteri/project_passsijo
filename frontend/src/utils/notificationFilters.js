import { parsePageParam } from './pageParam.js';

/**
 * The filters of the notification page as the ADDRESS holds them (`?filter=unread&page=2`): "unread" (the contract's `unreadOnly`) or all, and a page. Anything else is ignored and reported, so a hand-edited address
 * never asks the server for a value the contract does not have.
 * @param {URLSearchParams} params
 * @returns {{ unreadOnly: boolean, page: number, invalidFilter: boolean }}
 */
export function parseNotificationFilters(params) {
  const raw = params.get('filter');
  const known = raw === 'unread';
  return { unreadOnly: known, page: parsePageParam(params.get('page')), invalidFilter: raw !== null && !known };
}

/** The address search for a filter: no parameter for "all" and for page 1. */
export function notificationFilterSearch({ unreadOnly, page }) {
  const search = {};
  if (unreadOnly) search.filter = 'unread';
  if (page > 1) search.page = String(page);
  return search;
}
