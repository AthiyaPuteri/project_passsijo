import { http } from 'msw';
import { cashActivityOf } from '../cashActivity.js';
import { STARTING_CASH } from '../data/anchor.js';
import { freshCash } from '../data/index.js';
import { apiPath, clone, jsonResponse, paginate, readPagination, validationError } from '../http.js';
import { cashWithPlaced } from '../orderPlacement.js';
import { withScenario } from '../scenarios.js';
import { resolveScope } from './scope.js';

/**
 * GET /api/v1/accounts/{accountId}/cash[?paperRunId] -> CashView. "Empty" is a fresh run with only its starting cash.
 * GET /api/v1/accounts/{accountId}/cash/activity[?paperRunId&page&pageSize] -> the cash history of the run (cashActivity.js)
 */
export const cashHandlers = [
  http.get(
    apiPath('/accounts/:accountId/cash'),
    withScenario('cash', ({ params, request, empty }) => {
      const scope = resolveScope(params.accountId, 'params', new URL(request.url).searchParams);
      if (scope.response) return scope.response;
      const { paperRunId, status } = scope.run;
      return jsonResponse(clone(empty ? freshCash(paperRunId, status) : cashWithPlaced(paperRunId)));
    }),
  ),
  http.get(
    apiPath('/accounts/:accountId/cash/activity'),
    withScenario('cash', ({ params, request, empty }) => {
      const search = new URL(request.url).searchParams;
      const scope = resolveScope(params.accountId, 'params', search);
      if (scope.response) return scope.response;
      const pagination = readPagination(search);
      if (pagination.details) return validationError(pagination.details);
      const lines = cashActivityOf(scope.run, STARTING_CASH);
      return jsonResponse({ ...paginate(empty ? lines.slice(-1) : lines, pagination), paperRunId: scope.run.paperRunId });
    }),
  ),
];
