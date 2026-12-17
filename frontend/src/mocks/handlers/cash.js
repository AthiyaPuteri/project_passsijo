import { http } from 'msw';
import { freshCash } from '../data/index.js';
import { apiPath, clone, jsonResponse } from '../http.js';
import { cashWithPlaced } from '../orderPlacement.js';
import { withScenario } from '../scenarios.js';
import { resolveScope } from './scope.js';

/** GET /api/v1/accounts/{accountId}/cash[?paperRunId] -> CashView. "Empty" is a fresh run with only its starting cash. */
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
];
