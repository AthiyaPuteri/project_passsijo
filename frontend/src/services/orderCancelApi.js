import { AppError, ERROR_CODES } from './appError.js';
import { cancelBodyOf, cancelPathOf, isCancelRequest } from '../utils/cancelOrderContract.js';
import { isIdempotencyKey } from '../utils/idempotencyKey.js';
import { normalizeOrder } from '../utils/orderContract.js';

/**
 * The write service of POST /orders/{orderId}/cancel (Batch 15b; OpenAPI `POST /api/v1/orders/{orderId}/cancel`, parameter Idempotency-Key, optional body `{ expectedVersion }`, answer 200 = Order). ONE function, built on a transport the CALLER gives it.
 *
 * It is deliberately NOT wired to the app: no getter, no import of authServices.js or readTransport.js, and nothing in the application imports this file (src/features/cancellation/cancel.architecture.test.js proves it). A later batch connects it,
 * behind the contract gates and the write-transport decision (SUB-14), not this one.
 *
 * Rules it keeps:
 * - the request must be a cancel request and the key a UUID, else nothing is sent (INVALID_REQUEST). The key is NEVER made here (and never the key of an order submission: the caller makes one per cancel intent);
 * - the key goes in the `Idempotency-Key` header, the body is `{ expectedVersion }` or `{}` (always an object), `Authorization: Bearer` through the transport (`auth: 'bearer'`);
 * - `replay: 'never'` and no loop: the auth transport already never refreshes or replays a POST, and this service never sends twice;
 * - the answer must be a 200 with an Order that is the order that was asked to be cancelled AND whose status is CANCELED. A 200 about anything else (another order, another account or run, any other status, an older version than the one the
 *   user saw, fewer fills than the user saw) is an outcome the screen can not establish, so it is an AppError INVALID_RESPONSE with `outcomeUncertain: true`: the server may have cancelled the order.
 *
 * The 200 means "canceled" and nothing more: the open remainder only, the fills stay, and how much money was released is NOT in the answer (finding CAN-05); this service reports none.
 *
 * @param {{ post: (path: string, body: unknown, options: object) => Promise<{ data: unknown, status: number, headers: Headers, requestId: string | null }> }} transport an auth transport (createAuthTransport)
 */
export function createOrderCancelApi(transport) {
  if (!transport || typeof transport.post !== 'function') throw new TypeError('createOrderCancelApi needs a transport with post.');

  const unreadable = (message, cause, status = null) => new AppError(message, { status, code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true, cause });

  return Object.freeze({
    /**
     * @param {object} input
     * @param {object} input.request a cancel request (utils/cancelOrderContract.js)
     * @param {string} input.idempotencyKey the key of THIS cancel intent (this function never makes one)
     * @param {number} [input.generation] the authentication generation the attempt belongs to: the transport sends nothing when it is no longer the current one
     * @param {AbortSignal} [input.signal]
     * @returns {Promise<{ order: object, replayed: boolean, requestId: string | null }>} `replayed` is true when the server answered with its stored first answer (`Idempotency-Replayed: true`)
     */
    async cancelOrder({ request, idempotencyKey, generation, signal } = {}) {
      if (!isCancelRequest(request)) throw new AppError('The cancel request is not valid.', { code: ERROR_CODES.INVALID_REQUEST });
      if (!isIdempotencyKey(idempotencyKey)) throw new AppError('The Idempotency-Key is not a UUID.', { code: ERROR_CODES.INVALID_REQUEST });
      const options = { auth: 'bearer', replay: 'never', headers: { 'Idempotency-Key': idempotencyKey } };
      if (generation !== undefined) options.generation = generation;
      if (signal !== undefined) options.signal = signal;

      const answer = await transport.post(cancelPathOf(request.orderId), cancelBodyOf(request), options);

      if (answer.status !== 200) throw unreadable('The server answered a success that is not 200.', undefined, answer.status);
      let order;
      try {
        order = normalizeOrder(answer.data);
      } catch (cause) {
        throw unreadable('The answer to the cancellation could not be read.', cause, answer.status);
      }
      if (order.orderId !== request.orderId || order.accountId !== request.accountId || order.paperRunId !== request.paperRunId) {
        throw unreadable('The answer is about a different order than the one cancelled.', undefined, answer.status);
      }
      if (order.status !== 'CANCELED') throw unreadable('The answer does not say the order is canceled.', undefined, answer.status);
      // Versions and fills only go forward: an answer older than what the user saw, or with fewer fills, can not be the result of cancelling that order.
      if (request.expectedVersion !== null && order.version !== null && order.version < request.expectedVersion) throw unreadable('The answer is older than the order the user saw.', undefined, answer.status);
      if (request.observedFilledQuantity !== null && order.filledQuantity !== null && order.filledQuantity < request.observedFilledQuantity) throw unreadable('The answer shows fewer fills than the user saw.', undefined, answer.status);
      return { order, replayed: answer.headers?.get?.('Idempotency-Replayed') === 'true', requestId: answer.requestId ?? null };
    },
  });
}
