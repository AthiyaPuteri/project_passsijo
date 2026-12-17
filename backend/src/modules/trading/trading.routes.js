/**
 * Order routes (signed-in owner).
 *
 *   POST /api/v1/orders                       place a LIMIT DAY order        (Idempotency-Key)
 *   GET  /api/v1/orders/estimate?...           what a LIMIT DAY order would cost (changes nothing)
 *   GET  /api/v1/orders?accountId=&paperRunId=&status=&page=&pageSize=
 *   GET  /api/v1/orders/:orderId               order with history, reservation and fills
 *   POST /api/v1/orders/:orderId/cancel        cancel the open part           (Idempotency-Key)
 */
import { Router } from 'express';
import { z } from 'zod';
import { requireIdempotencyKey, sendIdempotentResult } from '../../middleware/requireIdempotencyKey.js';
import { validate } from '../../middleware/validate.js';
import { pageQuerySchema, pageResponse } from '../../shared/pagination.js';
import { idParam, positiveMoney, safeId } from '../../shared/schemas.js';

const ORDER_STATUSES = ['QUEUED', 'PENDING_ACK', 'WORKING', 'PARTIALLY_FILLED', 'FILLED', 'CANCELED', 'REJECTED', 'EXPIRED', 'UNKNOWN'];

/** Body of POST /orders. `.strict()` rejects extra fields such as "status" or "fee". */
export const placeOrderBody = z
  .object({
    accountId: safeId,
    paperRunId: safeId,
    instrumentId: safeId,
    side: z.enum(['BUY', 'SELL']),
    orderType: z.literal('LIMIT'),
    quantity: safeId,
    limitPrice: positiveMoney,
    timeInForce: z.literal('DAY'),
  })
  .strict();

/** Query of GET /orders/estimate: the order's own fields, as text (a LIMIT DAY order is the only kind). */
const estimateQuery = z
  .object({ accountId: idParam, paperRunId: idParam, instrumentId: idParam, side: z.enum(['BUY', 'SELL']), quantity: idParam, limitPrice: positiveMoney })
  .strict();

const orderParams = z.object({ orderId: idParam }).strict();
const listQuery = pageQuerySchema
  .extend({ accountId: idParam, paperRunId: idParam.optional(), status: z.enum(ORDER_STATUSES).optional() })
  .strict();
const cancelBody = z.object({ expectedVersion: z.number().int().min(0).optional() }).strict();

export function createTradingRouter({ tradingService, authenticate }) {
  const router = Router();
  const idempotent = requireIdempotencyKey();

  router.post('/orders', authenticate, idempotent, validate({ body: placeOrderBody }), async (req, res) => {
    const result = await tradingService.placeOrder({ userId: req.auth.userId, idempotencyKey: req.idempotencyKey, order: req.valid.body });
    sendIdempotentResult(req, res, result, result.body.orderId ? { Location: `/api/v1/orders/${result.body.orderId}` } : {});
  });

  router.get('/orders', authenticate, validate({ query: listQuery }), async (req, res) => {
    const { page, pageSize, accountId, paperRunId, status } = req.valid.query;
    const result = await tradingService.listOrders({ userId: req.auth.userId, accountId, paperRunId, status, page: { page, pageSize } });
    res.json({ ...pageResponse(result.data, { page, pageSize }, result.total), paperRunId: result.paperRunId });
  });

  // Before /orders/:orderId, or "estimate" would be read as an order id.
  router.get('/orders/estimate', authenticate, validate({ query: estimateQuery }), async (req, res) => {
    res.json(await tradingService.estimateOrder({ userId: req.auth.userId, order: req.valid.query }));
  });

  router.get('/orders/:orderId', authenticate, validate({ params: orderParams }), async (req, res) => {
    res.json(await tradingService.getOrder({ userId: req.auth.userId, orderId: req.valid.params.orderId }));
  });

  router.post('/orders/:orderId/cancel', authenticate, idempotent, validate({ params: orderParams, body: cancelBody }), async (req, res) => {
    const result = await tradingService.cancelOrder({
      userId: req.auth.userId,
      orderId: req.valid.params.orderId,
      idempotencyKey: req.idempotencyKey,
      expectedVersion: req.valid.body.expectedVersion,
    });
    sendIdempotentResult(req, res, result);
  });

  return router;
}
