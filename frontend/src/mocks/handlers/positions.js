import { http } from 'msw';
import { apiPath, clone, jsonResponse } from '../http.js';
import { positionsWithPlaced } from '../orderPlacement.js';
import { withScenario } from '../scenarios.js';
import { resolveScope } from './scope.js';

/** GET /api/v1/accounts/{accountId}/positions[?paperRunId] -> { accountId, paperRunId, data: [Position] } */
export const positionHandlers = [
  http.get(
    apiPath('/accounts/:accountId/positions'),
    withScenario('positions', ({ params, request, empty }) => {
      const scope = resolveScope(params.accountId, 'params', new URL(request.url).searchParams);
      if (scope.response) return scope.response;
      const data = empty ? [] : clone(positionsWithPlaced(scope.run.paperRunId));
      return jsonResponse({ accountId: scope.accountId, paperRunId: scope.run.paperRunId, data });
    }),
  ),
];
