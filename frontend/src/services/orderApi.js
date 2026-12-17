import { AppError, ERROR_CODES } from './appError.js';
import { normalizeOrder, normalizeOrderPage } from '../utils/orderContract.js';

/**
 * Domain service of the order list and the order detail (Batch 11b; FE guide §8.2): one READ function per endpoint of the contract
 * (backend/docs/openapi.yaml, read only), on top of the read transport.
 *
 *   listOrders   GET /orders?accountId&paperRunId[&status]&page&pageSize   (the account and the run are ASKED FOR; `status` is one value of the enum: the contract has no other filter)
 *   getOrder     GET /orders/{orderId}                                       (no account or run is sent: the answer says which it belongs to, and the screen checks it)
 *
 * Nothing here writes: the transport it receives offers `get` only (placing and cancelling an order are later batches). A failure is the transport's AppError; an answer that is
 * not what the contract promises is INVALID_RESPONSE. That includes an answer that does not belong to what was asked: another page, another run, an order of another account
 * or run in a list, or another order than the one requested: it would be shown in a context it is not about. Nothing is kept: no cache, no store.
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport the read transport (services/readTransport.js)
 */
export function createOrderApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createOrderApi needs a read transport.');

  async function read(path, normalize, { signal, query } = {}) {
    const { data } = await transport.get(path, { signal, query });
    try {
      return normalize(data);
    } catch (cause) {
      throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
    }
  }

  return Object.freeze({
    listOrders: ({ accountId, paperRunId, status = null, page, pageSize, signal }) => read('/orders', (body) => {
      const answer = normalizeOrderPage(body);
      if (answer.page !== page) throw new TypeError('The answer is about another page.');
      if (answer.paperRunId !== paperRunId) throw new TypeError('The answer is about another run.');
      for (const order of answer.orders) {
        if (order.accountId !== accountId || order.paperRunId !== paperRunId) throw new TypeError('The list holds an order of another account or run.');
        if (status !== null && order.status !== status) throw new TypeError('The list holds an order that is not of the status asked for.');
      }
      return answer;
    }, { signal, query: status === null ? { accountId, paperRunId, page, pageSize } : { accountId, paperRunId, status, page, pageSize } }),

    getOrder: ({ orderId, signal }) => read(`/orders/${encodeURIComponent(String(orderId))}`, (body) => {
      const order = normalizeOrder(body);
      if (order.orderId !== orderId) throw new TypeError('The answer is about another order.');
      return order;
    }, { signal }),
  });
}
