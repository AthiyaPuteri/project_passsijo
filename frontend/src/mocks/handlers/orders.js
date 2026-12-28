import { http } from 'msw';
import { ORDER_STATUSES } from '../data/index.js';
import { apiPath, clone, fieldIssue, jsonResponse, notFound, paginate, parseId, readPagination, validationError } from '../http.js';
import { cancelAnswer, cancelOutcomeAnswer, currentOrder, ordersOfRun } from '../orderCancellation.js';
import { withDetail } from '../orderDetail.js';
import { estimateAnswer, outcomeAnswer, placeAnswer } from '../orderPlacement.js';
import { newRunOutcomeAnswer } from '../runReset.js';
import { withScenario } from '../scenarios.js';
import { transferOutcomeAnswer } from '../transferWrites.js';
import { resolveScope } from './scope.js';
import { tradingScopeOf } from './tradingScope.js';

/**
 * GET /api/v1/orders?accountId&paperRunId&status|group&page&pageSize
 *   -> { data, page, pageSize, total, paperRunId, counts }, newest first
 * GET /api/v1/orders/estimate?<the order's fields> -> OrderEstimate
 * GET /api/v1/orders/{orderId} -> OrderDetail (orderDetail.js)
 * POST /api/v1/orders (Idempotency-Key) -> 201 Order with what it holds
 * GET /api/v1/requests/{key}?operation=PLACE_ORDER -> the stored outcome of that POST (also CANCEL_ORDER, RESET_RUN, TOP_UP and WITHDRAW)
 *
 * Whose orders: the caller's (handlers/tradingScope.js). A customer who registered trades on their own new account; an order of somebody else is a 404.
 *
 * Orders are shown as the simulation would show them now (see orderSimulation.js). What the customer places lives in
 * memory (see orderPlacement.js), and so does what they cancel (orderCancellation.js).
 */
export const orderHandlers = [
  http.get(
    apiPath('/orders'),
    withScenario('orders', ({ request, empty }) => {
      const search = new URL(request.url).searchParams;
      const scope = resolveScope(search.get('accountId'), 'query', search, tradingScopeOf(request));
      if (scope.response) return scope.response;

      const pagination = readPagination(search);
      if (pagination.details) return validationError(pagination.details);

      const status = search.get('status');
      if (status !== null && !ORDER_STATUSES.includes(status)) {
        return validationError([fieldIssue('query', 'status', 'INVALID_VALUE', `status must be one of ${ORDER_STATUSES.join(', ')}.`)]);
      }

      const group = search.get('group');
      if (group !== null && (status !== null || !['OPEN', 'FINISHED'].includes(group))) {
        return validationError([fieldIssue('query', 'group', 'INVALID_VALUE', 'group must be OPEN or FINISHED, and not together with status.')]);
      }

      const all = empty ? [] : ordersOfRun(scope.run.paperRunId).filter((order) => order.accountId === scope.accountId);
      const finished = (order) => ['FILLED', 'CANCELED', 'REJECTED', 'EXPIRED'].includes(order.status);
      const visible = all.filter((order) => (status === null || order.status === status) && (group === null || finished(order) === (group === 'FINISHED')));
      visible.sort((a, b) => b.orderId - a.orderId); // newest first
      return jsonResponse({ ...paginate(clone(visible), pagination), paperRunId: scope.run.paperRunId, counts: { all: all.length, open: all.filter((order) => !finished(order)).length, finished: all.filter(finished).length } });
    }),
  ),

  // Before /orders/:orderId, or "estimate" would be read as an order id.
  http.get(
    apiPath('/orders/estimate'),
    withScenario('orders', ({ request }) => estimateAnswer(new URL(request.url).searchParams, tradingScopeOf(request))),
  ),

  http.post(
    apiPath('/orders'),
    withScenario('orders', async ({ request }) => placeAnswer(request.headers.get('idempotency-key'), await request.json().catch(() => null), tradingScopeOf(request))),
  ),

  // "Batalkan order" (src/mocks/orderCancellation.js). Before /orders/:orderId only for symmetry: the methods differ.
  http.post(
    apiPath('/orders/:orderId/cancel'),
    withScenario('orders', async ({ request, params }) => {
      const orderId = parseId(params.orderId);
      if (orderId === null) return validationError([fieldIssue('params', 'orderId', 'INVALID_ID', 'orderId must be a positive whole number.')]);
      const raw = await request.text();
      let body;
      try {
        body = raw === '' ? {} : JSON.parse(raw);
      } catch {
        body = null;
      }
      return cancelAnswer(request.headers.get('idempotency-key'), orderId, body, tradingScopeOf(request));
    }),
  ),

  http.get(
    apiPath('/requests/:key'),
    withScenario('orders', ({ request, params }) => {
      const operation = new URL(request.url).searchParams.get('operation');
      const trading = tradingScopeOf(request);
      if (operation === 'CANCEL_ORDER') return cancelOutcomeAnswer(params.key, trading);
      if (operation === 'RESET_RUN') return newRunOutcomeAnswer(params.key, trading);
      if (operation === 'TOP_UP' || operation === 'WITHDRAW') return transferOutcomeAnswer(params.key, operation, trading);
      return outcomeAnswer(params.key, operation, trading);
    }),
  ),

  http.get(
    apiPath('/orders/:orderId'),
    withScenario('orders', ({ request, params, empty }) => {
      const orderId = parseId(params.orderId);
      if (orderId === null) {
        return validationError([fieldIssue('params', 'orderId', 'INVALID_ID', 'orderId must be a positive whole number.')]);
      }
      const order = empty ? null : currentOrder(orderId, tradingScopeOf(request));
      return order ? jsonResponse(clone(withDetail(order))) : notFound('ORDER_NOT_FOUND', 'The order was not found.');
    }),
  ),
];
