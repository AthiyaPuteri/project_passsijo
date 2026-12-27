import { http, HttpResponse } from 'msw';
import { apiPath, errorResponse, fieldIssue, jsonResponse, nextRequestId, notFound, parseId, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';
import { WATCHLIST_NAME_MAX, addWatchlistItem, createWatchlist, deleteWatchlist, readWatchlists, removeWatchlistItem } from '../watchlistState.js';
import { isIsolatedCaller, ownerOf } from './owner.js';

const bodyOf = async (request) => {
  try {
    const value = await request.json();
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
};
const exactly = (body, keys) => body !== null && Object.keys(body).length === keys.length && keys.every((key) => Object.hasOwn(body, key));
/** Whose lists: a customer who registered has their own; everybody else is the demo customer (null), as everywhere in the mock (owner.js, A40). */
const customerOf = (request) => (isIsolatedCaller(request) ? ownerOf(request) : null);
const bad = (field, issue) => validationError([fieldIssue('body', field, issue, `${field} is not valid.`)]);

/**
 * The watchlists of the customer who asks (OpenAPI Watchlists, backend/docs/openapi.yaml read only), stateful in memory (src/mocks/watchlistState.js):
 *   GET    /api/v1/watchlists                                      -> { data: [Watchlist] }, oldest list first, each with its items and newest quotes
 *   POST   /api/v1/watchlists            { name }                  -> 201 Watchlist | 409 WATCHLIST_NAME_TAKEN | WATCHLIST_LIMIT_REACHED
 *   POST   /api/v1/watchlists/{id}/items { instrumentId }          -> 201 added | 200 already there | 404 | 409 WATCHLIST_FULL
 *   DELETE /api/v1/watchlists/{id}                                 -> 204: the list and its items | 404 WATCHLIST_NOT_FOUND
 *   DELETE /api/v1/watchlists/{id}/items/{instrumentId}            -> 204 (also when it was not there) | 404 WATCHLIST_NOT_FOUND
 * These are the only mock writes that are not a sign-in step, and they are not trading: src/mocks/architecture.test.js names them. None takes an Idempotency-Key (the
 * contract has none). The scenarios of the domain "watchlists" apply to the writes too (an error scenario refuses them; nothing changes).
 * ASUMSI: the "issue" names of a 400 (INVALID_VALUE) are invented, as everywhere in this mock layer.
 */
export const watchlistHandlers = [
  http.get(
    apiPath('/watchlists'),
    withScenario('watchlists', ({ request, empty }) => jsonResponse({ data: empty ? [] : readWatchlists(customerOf(request)) })),
  ),

  http.post(
    apiPath('/watchlists'),
    withScenario('watchlists', async ({ request }) => {
      const body = await bodyOf(request);
      if (!exactly(body, ['name']) || typeof body.name !== 'string' || body.name.trim() === '' || body.name.length > WATCHLIST_NAME_MAX) return bad('name', 'INVALID_VALUE');
      const result = createWatchlist(body.name, customerOf(request));
      if (result.conflict) return errorResponse({ status: 409, code: result.conflict, message: 'The watchlist could not be created.' });
      return jsonResponse(result.list, { status: 201 });
    }),
  ),

  http.post(
    apiPath('/watchlists/:watchlistId/items'),
    withScenario('watchlists', async ({ params, request }) => {
      const watchlistId = parseId(params.watchlistId);
      if (watchlistId === null) return validationError([fieldIssue('params', 'watchlistId', 'INVALID_ID', 'watchlistId must be a positive whole number.')]);
      const body = await bodyOf(request);
      if (!exactly(body, ['instrumentId']) || parseId(String(body.instrumentId)) === null || typeof body.instrumentId !== 'number') return bad('instrumentId', 'INVALID_VALUE');
      const result = addWatchlistItem(watchlistId, body.instrumentId, customerOf(request));
      if (result.missing) return notFound(result.missing, 'Not found.');
      if (result.conflict) return errorResponse({ status: 409, code: result.conflict, message: 'The watchlist is full.' });
      return jsonResponse(result.item, { status: result.created ? 201 : 200 });
    }),
  ),

  http.delete(
    apiPath('/watchlists/:watchlistId'),
    withScenario('watchlists', ({ request, params }) => {
      if (!deleteWatchlist(parseId(params.watchlistId), customerOf(request))) return notFound('WATCHLIST_NOT_FOUND', 'The watchlist was not found.');
      return new HttpResponse(null, { status: 204, headers: { 'X-Request-Id': nextRequestId() } });
    }),
  ),

  http.delete(
    apiPath('/watchlists/:watchlistId/items/:instrumentId'),
    withScenario('watchlists', ({ request, params }) => {
      const watchlistId = parseId(params.watchlistId);
      const instrumentId = parseId(params.instrumentId);
      if (watchlistId === null || instrumentId === null) return validationError([fieldIssue('params', 'watchlistId', 'INVALID_ID', 'The ids must be positive whole numbers.')]);
      const result = removeWatchlistItem(watchlistId, instrumentId, customerOf(request));
      if (result.missing) return notFound(result.missing, 'The watchlist was not found.');
      return new HttpResponse(null, { status: 204, headers: { 'X-Request-Id': nextRequestId() } });
    }),
  ),
];
