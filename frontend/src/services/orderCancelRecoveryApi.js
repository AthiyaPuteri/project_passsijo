import { AppError, ERROR_CODES } from './appError.js';
import { createOrderApi } from './orderApi.js';
import { isCancelRequest } from '../utils/cancelOrderContract.js';
import { isIdempotencyKey } from '../utils/idempotencyKey.js';
import { normalizeOrder } from '../utils/orderContract.js';

/**
 * The READ service that checks what became of a cancellation whose outcome is uncertain (Batch 15b). Two reads, nothing else; it has no `post`, makes no key and sends no cancellation (the architecture test proves it).
 *
 *   getReceipt  GET /requests/{idempotencyKey}?operation=CANCEL_ORDER   (OpenAPI: `operation` required and `CANCEL_ORDER` is in its enum; 200 = the stored outcome of THIS user's request with that key; 404 REQUEST_NOT_FOUND = no finished result yet)
 *   getOrder    GET /orders/{orderId}                                     (the order itself, through orderApi.getOrder, which already checks that the answer is the order asked for)
 *
 * Why this is a sibling of orderRecoveryApi.js and not a parameter of it: that service is built for PLACE_ORDER (it checks the answer against a PlaceOrderRequest). Generalising it would touch the recovery of order submissions, which is approved
 * and tested as it is. The order read is NOT duplicated: it is the existing createOrderApi.getOrder.
 *
 * What a receipt must be to be believed (anything else is INVALID_RESPONSE, which the model treats as uncertain, never as a result):
 *  - `operation` is CANCEL_ORDER and `idempotencyKey` is the key that was asked for;
 *  - `outcome` COMPLETED: `httpStatus` 200 and `response` an Order for EXACTLY the order of the request (id, account, run) whose status is CANCELED; `resourceKey`, when given, is the order's id as text. The shape of `response` is NOT in the
 *    OpenAPI (it is an untyped object; finding CAN-06 / SUB-18), so it is validated strictly here;
 *  - `outcome` REJECTED: `httpStatus` 409 or 422 (the stored business refusals of the OpenAPI) and `response.error.code` a text. The refusal's message and details are dropped.
 * A 404 is NOT a result: it can mean the cancel was never sent, or it is still being made, or it was a refusal the server does not store, or the receipt belongs to someone else. The retention of receipts is not stated (SUB-02).
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} reads a read transport
 */
export function createOrderCancelRecoveryApi(reads) {
  if (!reads || typeof reads.get !== 'function') throw new TypeError('createOrderCancelRecoveryApi needs a read transport.');

  const unreadable = (message, cause) => new AppError(message, { status: 200, code: ERROR_CODES.INVALID_RESPONSE, cause });
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const sameOrder = (order, request) => order.orderId === request.orderId && order.accountId === request.accountId && order.paperRunId === request.paperRunId;

  /** The same transport, with the authentication generation of the attempt: a read of another generation is not sent. */
  const pinned = (generation) => (generation === undefined ? reads : { get: (path, options = {}) => reads.get(path, { ...options, generation }) });

  function readReceipt(data, key, request) {
    if (!isObject(data)) throw unreadable('The receipt is not an object.');
    if (data.operation !== 'CANCEL_ORDER') throw unreadable('The receipt is for another operation.');
    if (typeof data.idempotencyKey !== 'string' || data.idempotencyKey.toLowerCase() !== key) throw unreadable('The receipt is for another key.');
    if (data.outcome === 'COMPLETED') {
      if (data.httpStatus !== 200) throw unreadable('A completed receipt must carry the 200.');
      let order;
      try {
        order = normalizeOrder(data.response);
      } catch (cause) {
        throw unreadable('The order in the receipt could not be read.', cause);
      }
      if (!sameOrder(order, request)) throw unreadable('The receipt is about a different order than the one cancelled.');
      if (order.status !== 'CANCELED') throw unreadable('The receipt does not say the order is canceled.');
      const { resourceKey } = data;
      if (resourceKey !== null && resourceKey !== undefined && resourceKey !== String(order.orderId)) throw unreadable('The receipt points to another order than its answer.');
      return { outcome: 'COMPLETED', order };
    }
    if (data.outcome === 'REJECTED') {
      const code = data.response?.error?.code;
      if (![409, 422].includes(data.httpStatus) || typeof code !== 'string' || code === '') throw unreadable('A rejected receipt must carry a stored refusal.');
      return { outcome: 'REJECTED', httpStatus: data.httpStatus, code };
    }
    throw unreadable('The receipt has an outcome the contract does not list.');
  }

  return Object.freeze({
    /**
     * @param {object} input
     * @param {string} input.key the Idempotency-Key of the cancel intent (this function never makes one)
     * @param {object} input.request the cancel request that was sent with it
     * @param {number} [input.generation] the authentication generation of the attempt
     * @param {AbortSignal} [input.signal]
     * @returns {Promise<{ outcome: 'COMPLETED', order: object } | { outcome: 'REJECTED', httpStatus: number, code: string }>}
     */
    async getReceipt({ key, request, generation, signal } = {}) {
      if (!isIdempotencyKey(key)) throw new AppError('The Idempotency-Key is not a UUID.', { code: ERROR_CODES.INVALID_REQUEST });
      if (!isCancelRequest(request)) throw new AppError('The cancel request is not valid.', { code: ERROR_CODES.INVALID_REQUEST });
      const { data } = await pinned(generation).get(`/requests/${encodeURIComponent(key)}`, { query: { operation: 'CANCEL_ORDER' }, signal });
      return readReceipt(data, key, request);
    },

    /**
     * The order as it is now. An answer about another order, or another account or run, is INVALID_RESPONSE; a missing order is the transport's 404.
     * @returns {Promise<object>} the order (orderContract.normalizeOrder)
     */
    async getOrder({ request, generation, signal } = {}) {
      if (!isCancelRequest(request)) throw new AppError('The cancel request is not valid.', { code: ERROR_CODES.INVALID_REQUEST });
      const order = await createOrderApi(pinned(generation)).getOrder({ orderId: request.orderId, signal });
      if (!sameOrder(order, request)) throw unreadable('The order is not the one that was cancelled.');
      return order;
    },
  });
}
