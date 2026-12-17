import { http } from 'msw';
import { freshPerformance, performanceByRun } from '../data/index.js';
import { apiPath, clone, jsonResponse } from '../http.js';
import { withScenario } from '../scenarios.js';
import { resolveScope } from './scope.js';

/** GET /api/v1/accounts/{accountId}/performance[?paperRunId]. "Empty" is a fresh run: no holdings, no profit or loss. */
export const performanceHandlers = [
  http.get(
    apiPath('/accounts/:accountId/performance'),
    withScenario('performance', ({ params, request, empty }) => {
      const scope = resolveScope(params.accountId, 'params', new URL(request.url).searchParams);
      if (scope.response) return scope.response;
      const { paperRunId } = scope.run;
      return jsonResponse(clone(empty ? freshPerformance(paperRunId) : performanceByRun[paperRunId]));
    }),
  ),
];
