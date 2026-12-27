import { translate } from '../../i18n/translate.js';
import { ORDERS_MESSAGES } from './messages.js';

const NUMBER = new Intl.NumberFormat('id-ID');
const isWholeLots = (shares, lotSize) => Number.isSafeInteger(lotSize) && lotSize > 0 && shares % lotSize === 0;

/** The number of an order as the documents, the notifications and the mobile app write it: the id itself. Empty when it is not one. */
export function formatOrderNumber(orderId) {
  return Number.isSafeInteger(orderId) && orderId > 0 ? String(orderId) : '';
}

/** A quantity of SHARES in lots when it is a whole number of lots ("5 lot"), else in shares ("150 lembar"); never a rounded lot. `lotSize` null = not known: shares. */
export function formatQuantity(shares, lotSize, language = 'id') {
  if (!Number.isSafeInteger(shares) || shares < 0) return null;
  if (isWholeLots(shares, lotSize)) return translate(ORDERS_MESSAGES, language, 'qty.lots', { count: NUMBER.format(shares / lotSize) });
  return translate(ORDERS_MESSAGES, language, 'qty.shares', { count: NUMBER.format(shares) });
}

/** The same with the shares beside the lots ("5 lot (500 lembar)"), when it is in lots. */
export function formatQuantityLong(shares, lotSize, language = 'id') {
  const short = formatQuantity(shares, lotSize, language);
  if (short === null || !isWholeLots(shares, lotSize)) return short;
  return translate(ORDERS_MESSAGES, language, 'qty.long', { short, count: NUMBER.format(shares) });
}

/** "2 dari 5 lot" (filled of ordered); in shares when the order is not a whole number of lots. */
export function formatFilledOf(filled, quantity, lotSize, language = 'id') {
  if (!Number.isSafeInteger(filled) || !Number.isSafeInteger(quantity) || filled < 0 || quantity < 0 || filled > quantity) return null;
  const whole = Number.isSafeInteger(lotSize) && lotSize > 0 && quantity % lotSize === 0 && filled % lotSize === 0;
  if (whole) return translate(ORDERS_MESSAGES, language, 'qty.filledLots', { filled: NUMBER.format(filled / lotSize), total: NUMBER.format(quantity / lotSize) });
  return translate(ORDERS_MESSAGES, language, 'qty.filledShares', { filled: NUMBER.format(filled), total: NUMBER.format(quantity) });
}

/** The part not filled yet, in shares; null when the two numbers can not be right (filled above ordered). */
export function remainingQuantity(filled, quantity) {
  if (!Number.isSafeInteger(filled) || !Number.isSafeInteger(quantity) || filled < 0 || quantity < 0 || filled > quantity) return null;
  return quantity - filled;
}
