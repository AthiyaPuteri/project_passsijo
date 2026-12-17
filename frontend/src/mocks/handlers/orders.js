import { http } from 'msw';
import { ORDER_STATUSES, findOrder, orders } from '../data/index.js';
import { apiPath, clone, fieldIssue, jsonResponse, notFound, paginate, parseId, readPagination, validationError } from '../http.js';
import { simulateOrder, simulatedOrders } from '../orderSimulation.js';
import { withScenario } from '../scenarios.js';
import { resolveScope } from './scope.js';

/**
 * GET /api/v1/orders?accountId&paperRunId&status&page&pageSize
 *   -> { data, page, pageSize, total, paperRunId }, newest first
 * GET /api/v1/orders/{orderId} -> Order
 *
 * Orders are shown as the simulation would show them now (see orderSimulation.js). Submitting and canceling
 * orders are not mocked in this batch.
 */
export const orderHandlers = [
  http.get(
    apiPath('/orders'),
    withScenario('orders', ({ request, empty }) => {
      const search = new URL(request.url).searchParams;
      const scope = resolveScope(search.get('accountId'), 'query', search);
      if (scope.response) return scope.response;

      const pagination = readPagination(search);
      if (pagination.details) return validationError(pagination.details);

      const status = search.get('status');
      if (status !== null && !ORDER_STATUSES.includes(status)) {
        return validationError([fieldIssue('query', 'status', 'INVALID_VALUE', `status must be one of ${ORDER_STATUSES.join(', ')}.`)]);
      }

      const inRun = orders.filter((order) => order.accountId === scope.accountId && order.paperRunId === scope.run.paperRunId);
      const visible = empty ? [] : simulatedOrders(inRun).filter((order) => status === null || order.status === status);
      visible.sort((a, b) => b.orderId - a.orderId); // newest first
      return jsonResponse({ ...paginate(clone(visible), pagination), paperRunId: scope.run.paperRunId });
    }),
  ),

  http.get(
    apiPath('/orders/:orderId'),
    withScenario('orders', ({ params, empty }) => {
      const orderId = parseId(params.orderId);
      if (orderId === null) {
        return validationError([fieldIssue('params', 'orderId', 'INVALID_ID', 'orderId must be a positive whole number.')]);
      }
      const order = empty ? null : findOrder(orderId);
      return order ? jsonResponse(clone(simulateOrder(order))) : notFound('ORDER_NOT_FOUND', 'The order was not found.');
    }),
  ),
];
