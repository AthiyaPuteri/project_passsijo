import { http } from 'msw';
import { ORDER_STATUSES, findOrder, orders } from '../data/index.js';
import { apiPath, clone, fieldIssue, jsonResponse, notFound, paginate, parseId, readPagination, validationError } from '../http.js';
import { estimateAnswer, findPlacedOrder, outcomeAnswer, placeAnswer, placedOrders } from '../orderPlacement.js';
import { simulateOrder, simulatedOrders } from '../orderSimulation.js';
import { withScenario } from '../scenarios.js';
import { resolveScope } from './scope.js';

/**
 * GET /api/v1/orders?accountId&paperRunId&status&page&pageSize
 *   -> { data, page, pageSize, total, paperRunId }, newest first
 * GET /api/v1/orders/estimate?<the order's fields> -> OrderEstimate
 * GET /api/v1/orders/{orderId} -> Order
 * POST /api/v1/orders (Idempotency-Key) -> 201 Order with what it holds
 * GET /api/v1/requests/{key}?operation=PLACE_ORDER -> the stored outcome of that POST
 *
 * Orders are shown as the simulation would show them now (see orderSimulation.js). What the customer places lives in
 * memory (see orderPlacement.js). Canceling an order is not mocked.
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
      const visible = empty ? [] : [...simulatedOrders(inRun), ...placedOrders(scope.run.paperRunId)].filter((order) => status === null || order.status === status);
      visible.sort((a, b) => b.orderId - a.orderId); // newest first
      return jsonResponse({ ...paginate(clone(visible), pagination), paperRunId: scope.run.paperRunId });
    }),
  ),

  // Before /orders/:orderId, or "estimate" would be read as an order id.
  http.get(
    apiPath('/orders/estimate'),
    withScenario('orders', ({ request }) => estimateAnswer(new URL(request.url).searchParams)),
  ),

  http.post(
    apiPath('/orders'),
    withScenario('orders', async ({ request }) => placeAnswer(request.headers.get('idempotency-key'), await request.json().catch(() => null))),
  ),

  http.get(
    apiPath('/requests/:key'),
    withScenario('orders', ({ request, params }) => outcomeAnswer(params.key, new URL(request.url).searchParams.get('operation'))),
  ),

  http.get(
    apiPath('/orders/:orderId'),
    withScenario('orders', ({ params, empty }) => {
      const orderId = parseId(params.orderId);
      if (orderId === null) {
        return validationError([fieldIssue('params', 'orderId', 'INVALID_ID', 'orderId must be a positive whole number.')]);
      }
      const seeded = findOrder(orderId);
      const order = empty ? null : seeded ? simulateOrder(seeded) : findPlacedOrder(orderId);
      return order ? jsonResponse(clone(order)) : notFound('ORDER_NOT_FOUND', 'The order was not found.');
    }),
  ),
];
