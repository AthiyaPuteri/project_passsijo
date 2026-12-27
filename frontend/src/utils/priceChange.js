import { moneyToMinor } from './money.js';

/**
 * Price change from two readings, with exact integer arithmetic (BigInt), never floating point (Batch 10a).
 * The contract has no change or percent field on a quote: it is read from the previous close and computed by the feature that needs it
 * (backend/docs/openapi.yaml, Quote and bars: `previousClose`). Nothing is computed when the reading before is missing or not positive.
 *
 * Percent is rounded half away from zero to two decimals and written the Indonesian way ("+2,80%", with the real minus sign U+2212).
 */
/**
 * Whether a price may differ from what the market does now. The server's `isStale` is about age alone, so every price has it after the close; then the last price is simply the last price.
 * For showing only: whether an order may be sent also depends on the session (useStockDetail.js).
 * @param {{ isStale: boolean, tradingStatus: string | null } | null | undefined} quote
 */
export const isPriceOld = (quote) => quote?.isStale === true && quote.tradingStatus !== 'CLOSED';

const MINUS = '\u2212';

function divideRounded(a, b) {
  const sign = (a < 0n) === (b < 0n) ? 1n : -1n;
  const x = a < 0n ? -a : a;
  const y = b < 0n ? -b : b;
  return sign * ((2n * x + y) / (2n * y));
}

function percentText(hundredths) {
  const negative = hundredths < 0n;
  const abs = negative ? -hundredths : hundredths;
  const text = `${abs / 100n},${(abs % 100n).toString().padStart(2, '0')}%`;
  if (hundredths > 0n) return `+${text}`;
  return negative ? `${MINUS}${text}` : text;
}

/** A percentage the server gives with two decimals ("4.94", "-0.50") as text ("+4,94%"). */
export const formatPercent = (value) => percentText(moneyToMinor(value));

/**
 * @param {string | null | undefined} last canonical money ("5500.00")
 * @param {string | null | undefined} previous canonical money of the reading before ("5350.00")
 * @returns {{ amount: string, percent: string, direction: 'up' | 'down' | 'flat' } | null}
 *   `amount` is a signed canonical money string ("150.00", "-15.00"), `percent` is ready text ("+2,80%"). null when it can not be computed.
 */
export function computePriceChange(last, previous) {
  if (typeof last !== 'string' || typeof previous !== 'string') return null;
  let now;
  let before;
  try {
    now = moneyToMinor(last);
    before = moneyToMinor(previous);
  } catch {
    return null;
  }
  if (before <= 0n) return null;
  const diff = now - before;
  const negative = diff < 0n;
  const abs = (negative ? -diff : diff).toString().padStart(3, '0');
  const amount = `${negative ? '-' : ''}${abs.slice(0, -2)}.${abs.slice(-2)}`;
  const percent = percentText(divideRounded(diff * 10_000n, before));
  return { amount, percent, direction: diff > 0n ? 'up' : diff < 0n ? 'down' : 'flat' };
}

/** An index level or a change between two levels with up to four decimals ("1248.3700"): { change, percent, direction } as numbers/text, or null. */
export function computeLevelChange(close, previous) {
  const scaled = (text) => {
    if (typeof text !== 'string' || !/^\d{1,12}(\.\d{1,4})?$/.test(text)) return null;
    const [whole, fraction = ''] = text.split('.');
    return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0'));
  };
  const now = scaled(close);
  const before = scaled(previous);
  if (now === null || before === null || before <= 0n || now <= 0n) return null;
  const diff = now - before;
  return {
    change: Number(divideRounded(diff, 100n)) / 100,
    percent: percentText(divideRounded(diff * 10_000n, before)),
    direction: diff > 0n ? 'up' : diff < 0n ? 'down' : 'flat',
  };
}
