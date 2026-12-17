import { ORDER_TYPE, TIME_IN_FORCE, groupDigits } from './ticketModel.js';

/**
 * The model of the order REVIEW, PURE: no React, no request, no store. It turns the exact request the customer is about to send and the server's estimate of that request into the one object the review dialog draws.
 * It only SELECTS and LABELS; it computes no value, fee, total, step or limit.
 *
 * - The figures are the SERVER's (GET /orders/estimate, which runs the checks of placing the order). Without an estimate every one of them is null ("not available"), never zero.
 * - `confirmable` is true only with an estimate in hand: an order can never be sent from a review that shows no cost. The server checks everything again when the order arrives.
 * - The last market price is a different thing from the limit price the customer typed; it is carried apart (`lastPrice`) and never stands in for the limit price.
 *
 * @param {object} input
 * @param {{ symbol: string, name: string }} input.instrument
 * @param {object} input.request the PlaceOrderRequest
 * @param {string} input.lots the lots as typed (canonical whole-number text)
 * @param {{ kind: 'money' | 'text', value: string } | null} input.funds the side's own figure (buying power or sellable shares), null when not known
 * @param {string | null} [input.lastPrice]
 * @param {{ status: 'loading' } | { status: 'ready', data: object } | { status: 'refused' | 'failed', message: string }} input.estimate
 */
export function buildReview({ instrument, request, lots, funds, lastPrice = null, estimate }) {
  const buy = request.side === 'BUY';
  const data = estimate.status === 'ready' ? estimate.data : null;
  return {
    status: estimate.status,
    message: estimate.message ?? null,
    side: request.side,
    sideLabel: buy ? 'Beli' : 'Jual',
    word: buy ? 'beli' : 'jual',
    instrument: { symbol: instrument.symbol, name: instrument.name },
    orderType: ORDER_TYPE,
    timeInForce: TIME_IN_FORCE,
    orderTypeLabel: 'Limit, berlaku hari ini',
    price: request.limitPrice,
    lots,
    sharesText: groupDigits(String(request.quantity)),
    funds,
    fundsLabel: buy ? 'Daya beli' : 'Bisa dijual',
    lastPrice,
    estimates: { value: data?.grossValue ?? null, fees: data?.estimatedFees ?? null, total: data?.estimatedTotal ?? null },
    totalLabel: buy ? 'Total dana ditahan' : 'Perkiraan diterima',
    session: data ? { queued: data.firstStatus === 'QUEUED', date: data.sessionDate, expiresAt: data.expiresAt } : null,
    confirmable: data !== null,
  };
}
