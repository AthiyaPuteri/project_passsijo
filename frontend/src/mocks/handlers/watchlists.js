import { http, HttpResponse } from 'msw';
import { apiPath, errorResponse, fieldIssue, jsonResponse, nextRequestId, notFound, parseId, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';
import { WATCHLIST_NAME_MAX, addWatchlistItem, createWatchlist, readWatchlists, removeWatchlistItem } from '../watchlistState.js';

const bodyOf = async (request) => {
  try {
    const value = await request.json();
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
};
const exactly = (body, keys) => body !== null && Object.keys(body).length === keys.length && keys.every((key) => Object.hasOwn(body, key));
const bad = (field, issue) => validationError([fieldIssue('body', field, issue, `${field} is not valid.`)]);

/**
 * The watchlists of the customer (OpenAPI Watchlists, backend/docs/openapi.yaml read only), stateful in memory (src/mocks/watchlistState.js):
 *   GET    /api/v1/watchlists                                      -> { data: [Watchlist] }, oldest list first, each with its items and newest quotes
 *   POST   /api/v1/watchlists            { name }                  -> 201 Watchlist | 409 WATCHLIST_NAME_TAKEN | WATCHLIST_LIMIT_REACHED
 *   POST   /api/v1/watchlists/{id}/items { instrumentId }          -> 201 added | 200 already there | 404 | 409 WATCHLIST_FULL
 *   DELETE /api/v1/watchlists/{id}/items/{instrumentId}            -> 204 (also when it was not there) | 404 WATCHLIST_NOT_FOUND
 * These are the only mock writes that are not a sign-in step, and they are not trading: src/mocks/architecture.test.js names them. None takes an Idempotency-Key (the
 * contract has none). The scenarios of the domain "watchlists" apply to the writes too (an error scenario refuses them; nothing changes). Deleting a whole list is not mocked.
 * ASUMSI: the "issue" names of a 400 (INVALID_VALUE) are invented, as everywhere in this mock layer.
 */
export const watchlistHandlers = [
  http.get(
    apiPath('/watchlists'),
    withScenario('watchlists', ({ empty }) => jsonResponse({ data: empty ? [] : readWatchlists() })),
  ),

  http.post(
    apiPath('/watchlists'),
    withScenario('watchlists', async ({ request }) => {
      const body = await bodyOf(request);
      if (!exactly(body, ['name']) || typeof body.name !== 'string' || body.name.trim() === '' || body.name.length > WATCHLIST_NAME_MAX) return bad('name', 'INVALID_VALUE');
      const result = createWatchlist(body.name);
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
      const result = addWatchlistItem(watchlistId, body.instrumentId);
      if (result.missing) return notFound(result.missing, 'Not found.');
      if (result.conflict) return errorResponse({ status: 409, code: result.conflict, message: 'The watchlist is full.' });
      return jsonResponse(result.item, { status: result.created ? 201 : 200 });
    }),
  ),

  http.delete(
    apiPath('/watchlists/:watchlistId/items/:instrumentId'),
    withScenario('watchlists', ({ params }) => {
      const watchlistId = parseId(params.watchlistId);
      const instrumentId = parseId(params.instrumentId);
      if (watchlistId === null || instrumentId === null) return validationError([fieldIssue('params', 'watchlistId', 'INVALID_ID', 'The ids must be positive whole numbers.')]);
      const result = removeWatchlistItem(watchlistId, instrumentId);
      if (result.missing) return notFound(result.missing, 'The watchlist was not found.');
      return new HttpResponse(null, { status: 204, headers: { 'X-Request-Id': nextRequestId() } });
    }),
  ),
];
