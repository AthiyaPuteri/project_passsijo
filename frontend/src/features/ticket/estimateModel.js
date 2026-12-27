import { AppError } from '../../services/appError.js';
import { formatIDR, isCanonicalMoney } from '../../utils/money.js';
import { groupDigits } from './ticketModel.js';
import { sentences, translate } from '../../i18n/translate.js';
import { TICKET_MESSAGES } from './messages.js';

/**
 * What a failed GET /orders/estimate means for the ticket. PURE: no React, no request, no store.
 *
 * - 'refused': the server checked the order and would not take it as it is (`field` says which field to change, null when neither). Asking again with the same values gives the same answer.
 * - 'failed': there is no answer about the order (a paused service, missing market data, no connection, an answer that could not be read). It says nothing about the order and may be asked again.
 *
 * The figures come from the answer's details and are shown only when they are well formed. The server's own message is never shown (it is English and not written for the customer).
 */
const money = (value) => (isCanonicalMoney(value) ? formatIDR(value) : null);
const sharesIn = (say) => (value) => (Number.isSafeInteger(value) && value >= 0 ? say('shares', { count: groupDigits(String(value)) }) : null);

const ISSUES = {
  INVALID_LOT_MULTIPLE: (v, say, shares) => ['lots', shares(v.lotSize) ? say('issue.lotMultiple', { shares: shares(v.lotSize) }) : say('issue.lotMultipleAny')],
  INVALID_PRICE_STEP: (v, say) => ['price', money(v.priceStep) ? say('check.step', { step: money(v.priceStep) }) : say('issue.stepAny')],
  PRICE_OUTSIDE_LIMIT: (v, say) => ['price', money(v.lowerLimit) && money(v.upperLimit) ? say('issue.outside', { low: money(v.lowerLimit), high: money(v.upperLimit) }) : say('issue.outsideAny')],
  ORDER_VALUE_TOO_LARGE: (v, say) => ['lots', money(v.maxOrderValue) ? say('issue.maxValue', { max: money(v.maxOrderValue) }) : say('issue.maxValueAny')],
  FEES_EXCEED_VALUE: (v, say) => ['lots', say('issue.fees')],
};

const CONFLICTS = {
  INSUFFICIENT_BUYING_POWER: (v, say) => ['lots', money(v.required) && money(v.available) ? say('conflict.buyingPower', { required: money(v.required), available: money(v.available) }) : say('conflict.buyingPowerAny')],
  INSUFFICIENT_SHARES: (v, say, shares) => ['lots', shares(v.available) ? say('conflict.shares', { shares: shares(v.available) }) : say('conflict.sharesAny')],
  INSTRUMENT_SUSPENDED: (v, say) => [null, say('conflict.suspended')],
  PAPER_RUN_CLOSED: (v, say) => [null, say('conflict.runClosed')],
  ACCOUNT_NOT_ACTIVE: (v, say) => [null, say('conflict.account')],
};

/** The codes of a service that is not ready; the words are messages.js `unavailable.<CODE>`. */
const UNAVAILABLE = new Set(['SERVICE_PAUSED', 'TRADING_RULES_MISSING', 'FEE_SCHEDULE_MISSING', 'CALENDAR_NOT_AVAILABLE', 'SETTLEMENT_CALENDAR_MISSING', 'MARKET_DATA_UNAVAILABLE']);

const refused = ([field, message]) => ({ kind: 'refused', field, message });

/**
 * @param {boolean} [isMasked] balances are hidden (the eye button), so the buying power is not told
 * @returns {{ kind: 'refused', field: 'price' | 'lots' | null, message: string } | { kind: 'failed', message: string }}
 */
export function describeEstimateFailure(error, language = 'id', isMasked = false) {
  const say = (key, values) => translate(TICKET_MESSAGES, language, key, values);
  const shares = sharesIn(say);
  if (error instanceof AppError) {
    if (error.status === 400) {
      const known = error.details.fieldErrors.find((item) => Object.hasOwn(ISSUES, item.issue ?? ''));
      return refused(known ? ISSUES[known.issue](known.values ?? {}, say, shares) : [null, say('refused.input')]);
    }
    if (error.status === 409 && Object.hasOwn(CONFLICTS, error.code)) return refused(CONFLICTS[error.code](isMasked && error.code === 'INSUFFICIENT_BUYING_POWER' ? {} : error.details.values, say, shares));
    if (error.status === 404) return refused([null, say('refused.notFound')]);
    if (UNAVAILABLE.has(error.code)) return { kind: 'failed', message: sentences(say(`unavailable.${error.code}`), say('unavailable.later')) };
  }
  return { kind: 'failed', message: say('estimate.failed') };
}
