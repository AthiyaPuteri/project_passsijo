import { AppError, ERROR_CODES } from './appError.js';
import { isIdempotencyKey } from '../utils/idempotencyKey.js';
import { normalizePlacedOrder } from '../utils/orderContract.js';
import { isPlaceOrderRequest } from '../utils/placeOrderContract.js';

/**
 * The write service of POST /orders (Batch 14b; OpenAPI `POST /api/v1/orders`, parameter Idempotency-Key, schemas PlaceOrderRequest and Order). ONE function, built on a transport the CALLER gives it.
 *
 * It is deliberately NOT wired to the app: no getter, no import of authServices.js or readTransport.js, and nothing in the application imports this file (src/features/ticket/submission.architecture.test.js proves it).
 * A later batch connects it, behind the contract gates (TKT-01, TKT-02, TKT-20), not this one.
 *
 * Rules it keeps:
 * - the request must be exactly a PlaceOrderRequest and the key a UUID, else nothing is sent (INVALID_REQUEST);
 * - the key goes in the `Idempotency-Key` header, the request as the JSON body, `Authorization: Bearer` through the transport (`auth: 'bearer'`);
 * - `replay: 'never'` and no loop: the auth transport already never refreshes or replays a POST, and this service never sends twice or makes a second key;
 * - the answer must be a 201 with an Order that is the order that was asked for (same account, run, instrument, side, quantity and price). Anything else that came back as a success is an outcome the screen can not
 *   establish, so it is an AppError INVALID_RESPONSE with `outcomeUncertain: true`: the server may have created the order.
 *
 * @param {{ post: (path: string, body: unknown, options: object) => Promise<{ data: unknown, status: number, headers: Headers, requestId: string | null }> }} transport an auth transport (createAuthTransport)
 */
export function createOrderSubmissionApi(transport) {
  if (!transport || typeof transport.post !== 'function') throw new TypeError('createOrderSubmissionApi needs a transport with post.');

  const unreadable = (message, cause, status = null) => new AppError(message, { status, code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true, cause });

  return Object.freeze({
    /**
     * @param {object} input
     * @param {object} input.request a PlaceOrderRequest
     * @param {string} input.idempotencyKey the key of THIS attempt (this function never makes one)
     * @param {number} [input.generation] the authentication generation the attempt belongs to: the transport sends nothing when it is no longer the current one
     * @param {AbortSignal} [input.signal]
     * @returns {Promise<{ order: object, replayed: boolean, requestId: string | null }>} `replayed` is true when the server answered with its stored first answer (`Idempotency-Replayed: true`)
     */
    async placeOrder({ request, idempotencyKey, generation, signal } = {}) {
      if (!isPlaceOrderRequest(request)) throw new AppError('The order request is not a PlaceOrderRequest.', { code: ERROR_CODES.INVALID_REQUEST });
      if (!isIdempotencyKey(idempotencyKey)) throw new AppError('The Idempotency-Key is not a UUID.', { code: ERROR_CODES.INVALID_REQUEST });
      const options = { auth: 'bearer', replay: 'never', headers: { 'Idempotency-Key': idempotencyKey } };
      if (generation !== undefined) options.generation = generation;
      if (signal !== undefined) options.signal = signal;

      const answer = await transport.post('/orders', request, options);

      if (answer.status !== 201) throw unreadable('The server answered a success that is not 201.', undefined, answer.status);
      let order;
      try {
        order = normalizePlacedOrder(answer.data);
      } catch (cause) {
        throw unreadable('The answer to the order could not be read.', cause, answer.status);
      }
      const same = order.accountId === request.accountId && order.paperRunId === request.paperRunId && order.instrumentId === request.instrumentId
        && order.side === request.side && order.quantity === request.quantity && order.limitPrice === request.limitPrice;
      if (!same) throw unreadable('The answer is about a different order than the one sent.', undefined, answer.status);
      return { order, replayed: answer.headers?.get?.('Idempotency-Replayed') === 'true', requestId: answer.requestId ?? null };
    },
  });
}
