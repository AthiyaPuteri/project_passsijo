const NUMBER = new Intl.NumberFormat('id-ID');

/** The number of an order the way the prototype shows it: at least four digits ("0987", "1042"). It is only for display: the id itself is the number. */
export function formatOrderNumber(orderId) {
  return Number.isSafeInteger(orderId) && orderId > 0 ? String(orderId).padStart(4, '0') : '';
}

/** A quantity of SHARES in lots when it is a whole number of lots ("5 lot"), else in shares ("150 lembar"); never a rounded lot. `lotSize` null = not known: shares. */
export function formatQuantity(shares, lotSize) {
  if (!Number.isSafeInteger(shares) || shares < 0) return null;
  if (Number.isSafeInteger(lotSize) && lotSize > 0 && shares % lotSize === 0) return `${NUMBER.format(shares / lotSize)} lot`;
  return `${NUMBER.format(shares)} lembar`;
}

/** The same with the shares beside the lots ("5 lot (500 lembar)"), when it is in lots. */
export function formatQuantityLong(shares, lotSize) {
  const short = formatQuantity(shares, lotSize);
  if (short === null || short.endsWith('lembar')) return short;
  return `${short} (${NUMBER.format(shares)} lembar)`;
}

/** "2 dari 5 lot" (filled of ordered); in shares when the order is not a whole number of lots. */
export function formatFilledOf(filled, quantity, lotSize) {
  if (!Number.isSafeInteger(filled) || !Number.isSafeInteger(quantity) || filled < 0 || quantity < 0 || filled > quantity) return null;
  const whole = Number.isSafeInteger(lotSize) && lotSize > 0 && quantity % lotSize === 0 && filled % lotSize === 0;
  if (whole) return `${NUMBER.format(filled / lotSize)} dari ${NUMBER.format(quantity / lotSize)} lot`;
  return `${NUMBER.format(filled)} dari ${NUMBER.format(quantity)} lembar`;
}

/** The part not filled yet, in shares; null when the two numbers can not be right (filled above ordered). */
export function remainingQuantity(filled, quantity) {
  if (!Number.isSafeInteger(filled) || !Number.isSafeInteger(quantity) || filled < 0 || quantity < 0 || filled > quantity) return null;
  return quantity - filled;
}
