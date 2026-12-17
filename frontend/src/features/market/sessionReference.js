import { jakartaDay } from '../../utils/dates.js';
import { computePriceChange } from '../../utils/priceChange.js';

/**
 * What the latest quote and the latest daily bar may say TOGETHER (Batch 10c). The contract's quote has no change field; a bar has `previousClose` (the backend's
 * column comment: "Previous close"). A change from the quote to a bar's previous close is therefore only shown when it is the SAME trading day on both sides:
 *
 *   the latest bar with prices is for the Jakarta day of the quote's `observedAt`,  AND
 *   that bar's `previousClose` is a price,  AND
 *   the quote is not stale (a stale price is not "now": a change against it would read as a move of today),  AND
 *   the bar and the quote are of the same instrument (the service refuses an answer about another one).
 *
 * Otherwise there is no change ("Perubahan belum tersedia"): never the difference of the two latest closes, never a guess. The arithmetic is exact (utils/priceChange.js:
 * BigInt, half away from zero). A market that is CLOSED is not stale: its last price of the day still compares with the previous close of that day.
 *
 * `today` (the figures of "Harga hari ini") is the latest bar when it is the day the SERVER calls today; it says whether that session is still running (`isFinal` false).
 *
 * @param {{ lastPrice: string, observedAt: string, isStale: boolean } | null} quote
 * @param {{ sessionDate: string, open: string | null, high: string | null, low: string | null, close: string | null, previousClose: string | null, lowerLimit?: string | null, upperLimit?: string | null, volume: number, isFinal: boolean }[] | null} bars oldest first
 * @param {string | null} today the server's day, "YYYY-MM-DD": the `to` of the default bars read (never the quote's day, never this device's); null when it is not known
 */
export function sessionReference(quote, bars, today) {
  const priced = Array.isArray(bars) ? bars.filter((bar) => bar.close !== null) : [];
  const latest = priced.length > 0 ? priced[priced.length - 1] : null;
  let change = null;
  if (quote && latest && !quote.isStale && latest.previousClose !== null && jakartaDay(quote.observedAt) === latest.sessionDate) {
    change = computePriceChange(quote.lastPrice, latest.previousClose);
  }
  const todayBar = latest && latest.sessionDate === today ? latest : null;
  return {
    change,
    previousClose: change ? latest.previousClose : null,
    today: todayBar && { open: todayBar.open, high: todayBar.high, low: todayBar.low, previousClose: todayBar.previousClose, lowerLimit: todayBar.lowerLimit ?? null, upperLimit: todayBar.upperLimit ?? null, volume: todayBar.volume, inProgress: !todayBar.isFinal },
  };
}
