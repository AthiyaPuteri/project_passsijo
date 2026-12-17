import { moneyToMinor } from '../../utils/money.js';

const INDEX_FORMAT = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MINUS = '\u2212';

/** An index level or change as "1.248,37" (no currency: an index is not money). */
export function formatIndexValue(number) {
  return INDEX_FORMAT.format(number);
}

/** "+19,85" / "−3,10" / "0,00" with U+2212 as in the prototype. */
export function formatIndexChange(number, { percent = false } = {}) {
  const text = formatIndexValue(Math.abs(number));
  const suffix = percent ? '%' : '';
  if (number > 0) return `+${text}${suffix}`;
  if (number < 0) return `${MINUS}${text}${suffix}`;
  return `${text}${suffix}`;
}

/** Share of `part` in `total` (canonical money strings) as "47,6%". Exact integer arithmetic; null when the total is not positive. */
export function sharePercent(part, total) {
  const p = moneyToMinor(part);
  const t = moneyToMinor(total);
  if (t <= 0n) return null;
  const tenths = (p * 1000n * 2n + t) / (t * 2n); // rounded half up, in tenths of a percent
  return `${tenths / 10n},${tenths % 10n}%`.replace('.', ',');
}
