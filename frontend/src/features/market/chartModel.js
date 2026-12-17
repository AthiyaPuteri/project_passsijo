import { formatBusinessDate } from '../../utils/dates.js';
import { formatIDR, moneyToMinor } from '../../utils/money.js';
import { NUMBER_ID as NUMBER } from './format.js';
import { computePriceChange } from '../../utils/priceChange.js';

/**
 * Pure model of the daily candlestick chart (Batch 10a, 10c). It turns daily bars (canonical money strings; volume a bare number, its unit is not in the contract) into positions on a 0..100 scale,
 * the axis, and the figures under the chart. Prices are compared with exact integers (BigInt) and shown with formatIDR; the 0..100 positions are drawing
 * numbers only and are never shown. Nothing is generated: with no bars there is no chart.
 */
const toNumber = (money) => Number(moneyToMinor(money)) / 100;

/** A candle goes up when it closed at or above its open (the prototype draws it hollow), down when below (filled). */
export const isUp = (bar) => moneyToMinor(bar.close) >= moneyToMinor(bar.open);

function axisOf(bars, lastPrice) {
  const lows = bars.map((bar) => toNumber(bar.low));
  const highs = bars.map((bar) => toNumber(bar.high));
  if (lastPrice !== null) { // the last price line must lie on the chart
    lows.push(toNumber(lastPrice));
    highs.push(toNumber(lastPrice));
  }
  const min = Math.min(...lows);
  const max = Math.max(...highs);
  const step = Math.max(25, Math.ceil((max - min) / 4 / 25) * 25); // four intervals on a multiple of 25
  const low = Math.floor(min / step) * step;
  const high = low + step * Math.max(1, Math.ceil((max - low) / step)); // never a zero-height axis (one flat bar)
  const ticks = [];
  for (let tick = high; tick >= low; tick -= step) ticks.push(tick);
  return { low, high, ticks };
}

const money = (value) => formatIDR(value, { symbol: false });

/** One bar in words, for the readout under the chart and for a screen reader. */
export function describeBar(bar) {
  return `${formatBusinessDate(bar.sessionDate)}: dibuka ${money(bar.open)}, tertinggi ${money(bar.high)}, terendah ${money(bar.low)}, ditutup ${money(bar.close)}, volume ${NUMBER.format(bar.volume)}${bar.isFinal ? '' : ' (sesi masih berjalan)'}.`;
}

/**
 * @param {{ sessionDate: string, open: string | null, high: string | null, low: string | null, close: string | null, volume: number, isFinal: boolean }[]} bars oldest first, as the service gives them
 *   (a bar without prices is left out of the drawing: a day with no price is not a flat candle)
 * @param {{ lastPrice?: string | null }} options the last price of the quote (a line on the chart); it is NOT a price of any bar
 * @returns {null | { axis, candles, volumes, xLabels, lastY, lastPrice, rows, summary, text }}
 */
export function buildChart(bars, { lastPrice = null } = {}) {
  const priced = Array.isArray(bars) ? bars.filter((bar) => bar.close !== null) : [];
  if (priced.length === 0) return null;
  const axis = axisOf(priced, lastPrice);
  const span = axis.high - axis.low;
  const y = (price) => ((axis.high - price) / span) * 100;
  const n = priced.length;
  const x = (index) => ((index + 0.5) / n) * 100;
  const maxVolume = Math.max(...priced.map((bar) => bar.volume));

  const candles = priced.map((bar, index) => ({
    date: bar.sessionDate,
    x: x(index),
    width: (100 / n) * 0.5,
    up: isUp(bar),
    inProgress: !bar.isFinal,
    open: y(toNumber(bar.open)),
    close: y(toNumber(bar.close)),
    high: y(toNumber(bar.high)),
    low: y(toNumber(bar.low)),
  }));
  const volumes = priced.map((bar, index) => ({ date: bar.sessionDate, x: x(index), width: (100 / n) * 0.5, up: isUp(bar), height: maxVolume === 0 ? 0 : (bar.volume / maxVolume) * 100 }));

  // Labels: the first session, every fifth, and the last (the one before is dropped when it would sit on top of the last).
  const picks = priced.map((_, index) => index).filter((index) => index === 0 || index === n - 1 || index % 5 === 0);
  const labelIndexes = picks.filter((index, position) => !(position === picks.length - 2 && n - 1 - index < 4));
  const xLabels = labelIndexes.map((index) => ({ index, x: x(index), text: formatBusinessDate(priced[index].sessionDate).replace(/ \d{4}$/, '') }));

  const first = priced[0];
  const last = priced[n - 1];
  let highest = first.high;
  let lowest = first.low;
  for (const bar of priced) {
    if (moneyToMinor(bar.high) > moneyToMinor(highest)) highest = bar.high;
    if (moneyToMinor(bar.low) < moneyToMinor(lowest)) lowest = bar.low;
  }
  const totalVolume = priced.reduce((sum, bar) => sum + bar.volume, 0);
  // The change of the PERIOD: the first open to the last close of the bars drawn. It is not the change of today (the last bar may still be running).
  const change = computePriceChange(last.close, first.open);

  const summary = { change, highest, lowest, averageVolume: Math.round(totalVolume / n), from: first.sessionDate, to: last.sessionDate, sessions: n, inProgress: !last.isFinal };
  const text = `Grafik lilin harian, ${n} sesi, dari ${formatBusinessDate(first.sessionDate)} sampai ${formatBusinessDate(last.sessionDate)}. Dibuka ${money(first.open)}, `
    + `ditutup ${money(last.close)}${last.isFinal ? '' : ' (sesi terakhir masih berjalan)'}, tertinggi ${money(highest)}, terendah ${money(lowest)}.`
    + `${lastPrice === null ? '' : ` Garis putus-putus: harga terakhir ${money(lastPrice)}.`}`;

  return { axis, candles, volumes, xLabels, lastY: lastPrice === null ? null : y(toNumber(lastPrice)), lastPrice, rows: priced, summary, text };
}
