import { http } from 'msw';
import { watchlists } from '../data/index.js';
import { apiPath, clone, jsonResponse } from '../http.js';
import { withScenario } from '../scenarios.js';

/**
 * GET /api/v1/watchlists -> { data: [Watchlist] }, oldest list first, each with its items (in their sort order) and the newest quote of each.
 * Reading only: the contract's create, add and remove calls are not mocked (they belong to the watchlist management batch).
 */
export const watchlistHandlers = [
  http.get(
    apiPath('/watchlists'),
    withScenario('watchlists', ({ empty }) => jsonResponse({ data: empty ? [] : clone(watchlists) })),
  ),
];
