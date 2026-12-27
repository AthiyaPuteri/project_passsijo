import { ORDER_TYPE, TIME_IN_FORCE, groupDigits } from './ticketModel.js';
import { translate } from '../../i18n/translate.js';
import { TICKET_MESSAGES } from './messages.js';

/**
 * The model of the order REVIEW, PURE: no React, no request, no store. It turns the exact request the customer is about to send and the server's estimate of that request into the one object the review dialog draws.
 * It only SELECTS and LABELS; it computes no value, fee, total, step or limit.
 *
 * - The figures are the SERVER's (GET /orders/estimate, which runs the checks of placing the order). Without an estimate every one of them is null ("not available"), never zero.
 * - `confirmable` is true only with an estimate in hand and a price that is not old: an order can never be sent from a review that shows no cost. The server checks everything again when the order arrives.
 * - The last market price is a different thing from the limit price the customer typed; it is carried apart (`lastPrice`) and never stands in for the limit price.
 *
 * @param {object} input
 * @param {{ symbol: string, name: string }} input.instrument
 * @param {object} input.request the PlaceOrderRequest
 * @param {string} input.lots the lots as typed (canonical whole-number text)
 * @param {{ kind: 'money' | 'text', value: string } | null} input.funds the side's own figure (buying power or sellable shares), null when not known
 * @param {string | null} [input.lastPrice]
 * @param {boolean} [input.isPriceOld] the last price is past the server's age limit. It holds the order back only when it would go out now: after the close every price is old and the order waits in the queue
 * @param {{ name: string, detail: string } | null} [input.account] whose order it is
 * @param {{ status: 'loading' } | { status: 'ready', data: object } | { status: 'refused' | 'failed', message: string }} input.estimate
 */
export function buildReview({ instrument, request, lots, funds, lastPrice = null, isPriceOld = false, account = null, estimate, language = 'id' }) {
  const buy = request.side === 'BUY';
  const say = (key) => translate(TICKET_MESSAGES, language, key);
  const side = buy ? 'BUY' : 'SELL';
  const data = estimate.status === 'ready' ? estimate.data : null;
  const needsPrice = isPriceOld && data?.firstStatus === 'PENDING_ACK'; // not the quote's own trading status: the server leaves it on TRADING after the close
  return {
    status: estimate.status,
    message: estimate.message ?? null,
    side: request.side,
    sideLabel: say(`side.${side}`),
    word: say(`word.${side}`),
    instrument: { symbol: instrument.symbol, name: instrument.name },
    orderType: ORDER_TYPE,
    timeInForce: TIME_IN_FORCE,
    orderTypeLabel: say('orderType'),
    price: request.limitPrice,
    lots,
    sharesText: groupDigits(String(request.quantity)),
    funds,
    fundsLabel: say(buy ? 'buyingPower' : 'sellable'),
    lastPrice,
    needsPrice,
    account,
    estimates: { value: data?.grossValue ?? null, fees: data?.estimatedFees ?? null, total: data?.estimatedTotal ?? null },
    totalLabel: say(`total.${side}`),
    session: data ? { queued: data.firstStatus === 'QUEUED', date: data.sessionDate, expiresAt: data.expiresAt } : null,
    confirmable: data !== null && !needsPrice,
  };
}
