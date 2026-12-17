import { AppError, ERROR_CODES } from './appError.js';
import { createOrderApi } from './orderApi.js';
import { isIdempotencyKey } from '../utils/idempotencyKey.js';
import { normalizePlacedOrder } from '../utils/orderContract.js';
import { isPlaceOrderRequest } from '../utils/placeOrderContract.js';

/**
 * The READ service that checks what became of an order whose submission is uncertain (Batch 14c). Two reads, nothing else; it has no `post`, makes no key and sends no order (the architecture test proves it).
 *
 *   getReceipt  GET /requests/{idempotencyKey}?operation=PLACE_ORDER   (OpenAPI: path parameter a UUID, query `operation` required; 200 = the stored outcome of THIS user's request with that key; 404 REQUEST_NOT_FOUND = no finished result yet)
 *   getOrder    GET /orders/{orderId}                                  (only for an order id that a verified receipt gave; never a search of the list by price, time or quantity)
 *
 * It is built on a READ transport (`{ get }`, Bearer; services/readTransport.js pattern), which refreshes an expired token and replays a GET once (a read is safe to replay). Not wired to the app: nothing in the application imports this file.
 *
 * What a receipt must be to be believed (anything else is INVALID_RESPONSE, which the model treats as uncertain, never as a result):
 *  - `operation` is PLACE_ORDER and `idempotencyKey` is the key that was asked for;
 *  - `outcome` COMPLETED: `httpStatus` 201 and `response` an Order (normalizePlacedOrder) for EXACTLY the order that was sent (account, run, instrument, side, quantity, price); `resourceKey`, when given, is the order's id as text;
 *  - `outcome` REJECTED: `httpStatus` 409 or 422 (the stored business refusals of the OpenAPI) and `response.error.code` a text. The refusal's message and details are dropped.
 * A 404 is NOT a result: it can mean the order was never sent, or it is still being made, or the receipt belongs to someone else. The retention of receipts is not stated by the contract (SUB-02).
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} reads a read transport
 */
export function createOrderRecoveryApi(reads) {
  if (!reads || typeof reads.get !== 'function') throw new TypeError('createOrderRecoveryApi needs a read transport.');

  const unreadable = (message, cause) => new AppError(message, { status: 200, code: ERROR_CODES.INVALID_RESPONSE, cause });
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const sameOrder = (order, request) => order.accountId === request.accountId && order.paperRunId === request.paperRunId && order.instrumentId === request.instrumentId
    && order.side === request.side && order.quantity === request.quantity && order.limitPrice === request.limitPrice;

  /** The same transport, with the authentication generation of the attempt: a read of another generation is not sent. */
  const pinned = (generation) => (generation === undefined ? reads : { get: (path, options = {}) => reads.get(path, { ...options, generation }) });

  function readReceipt(data, key, request) {
    if (!isObject(data)) throw unreadable('The receipt is not an object.');
    if (data.operation !== 'PLACE_ORDER') throw unreadable('The receipt is for another operation.');
    if (typeof data.idempotencyKey !== 'string' || data.idempotencyKey.toLowerCase() !== key) throw unreadable('The receipt is for another key.');
    if (data.outcome === 'COMPLETED') {
      if (data.httpStatus !== 201) throw unreadable('A completed receipt must carry the 201.');
      let order;
      try {
        order = normalizePlacedOrder(data.response);
      } catch (cause) {
        throw unreadable('The order in the receipt could not be read.', cause);
      }
      if (!sameOrder(order, request)) throw unreadable('The receipt is about a different order than the one sent.');
      const { resourceKey } = data;
      if (resourceKey !== null && resourceKey !== undefined && resourceKey !== String(order.orderId)) throw unreadable('The receipt points to another order than its answer.');
      return { outcome: 'COMPLETED', order, orderId: order.orderId };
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
     * @param {string} input.key the Idempotency-Key of the attempt (this function never makes one)
     * @param {object} input.request the PlaceOrderRequest that was sent with it
     * @param {number} [input.generation] the authentication generation of the attempt
     * @param {AbortSignal} [input.signal]
     * @returns {Promise<{ outcome: 'COMPLETED', order: object, orderId: number } | { outcome: 'REJECTED', httpStatus: number, code: string }>}
     */
    async getReceipt({ key, request, generation, signal } = {}) {
      if (!isIdempotencyKey(key)) throw new AppError('The Idempotency-Key is not a UUID.', { code: ERROR_CODES.INVALID_REQUEST });
      if (!isPlaceOrderRequest(request)) throw new AppError('The order request is not a PlaceOrderRequest.', { code: ERROR_CODES.INVALID_REQUEST });
      const { data } = await pinned(generation).get(`/requests/${encodeURIComponent(key)}`, { query: { operation: 'PLACE_ORDER' }, signal });
      return readReceipt(data, key, request);
    },

    /**
     * The order a verified receipt points to, as it is now. An answer about another order, or an order that is not the one sent, is INVALID_RESPONSE; a missing order is the transport's 404.
     * @returns {Promise<object>} the order (orderContract.normalizeOrder)
     */
    async getOrder({ orderId, request, generation, signal } = {}) {
      if (!Number.isSafeInteger(orderId) || orderId < 1) throw new AppError('The order id is not valid.', { code: ERROR_CODES.INVALID_REQUEST });
      if (!isPlaceOrderRequest(request)) throw new AppError('The order request is not a PlaceOrderRequest.', { code: ERROR_CODES.INVALID_REQUEST });
      const order = await createOrderApi(pinned(generation)).getOrder({ orderId, signal });
      if (!sameOrder(order, request)) throw unreadable('The order is not the one that was sent.');
      return order;
    },
  });
}
