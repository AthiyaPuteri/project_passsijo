import { parsePageParam } from './pageParam.js';
import { DOCUMENT_TYPES } from './documentContract.js';

/**
 * The filters of the document list as the ADDRESS holds them (`?type=MONTHLY_STATEMENT&page=2`): one document type of the contract at most, and a page. Anything else in the address
 * (an unknown type, a lower-case type, a list of types) is ignored and reported, so a hand-edited address never asks the server for a value the contract does not have.
 * @param {URLSearchParams} params
 * @returns {{ type: string | null, page: number, invalidType: boolean }}
 */
export function parseDocumentFilters(params) {
  const raw = params.get('type');
  const known = raw !== null && DOCUMENT_TYPES.includes(raw);
  return { type: known ? raw : null, page: parsePageParam(params.get('page')), invalidType: raw !== null && !known };
}

/** The address search for a filter: no parameter for "all" and for page 1. */
export function documentFilterSearch({ type, page }) {
  const search = {};
  if (type) search.type = type;
  if (page > 1) search.page = String(page);
  return search;
}
