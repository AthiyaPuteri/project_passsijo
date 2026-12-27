import { computePriceChange } from '../../utils/priceChange.js';
import { minorToMoney, moneyToMinor } from '../../utils/money.js';
import { MOCK_NOW, QUOTE_OBSERVED_AT } from './anchor.js';
import { barsByInstrument } from './bars.js';
import { deepFreeze } from './freeze.js';

/**
 * The newest trading day of each stock (`latestDay` of GET /instruments) and of the whole market (GET /market/summary), both from the newest daily bars, so the list,
 * the summary and the chart can never disagree.
 *
 * ASUMSI: the number of trades (frequency) is invented: one trade per 2,600 shares.
 */
const newest = Object.entries(barsByInstrument).map(([instrumentId, bars]) => ({ instrumentId, bar: bars[bars.length - 1] }));
const tradesOf = (bar) => Math.round(bar.volume / 2_600);
const difference = (bar) => moneyToMinor(bar.close) - moneyToMinor(bar.previousClose);

export const latestDays = deepFreeze(Object.fromEntries(newest.map(({ instrumentId, bar }) => [instrumentId, {
  sessionDate: bar.sessionDate,
  lastPrice: bar.close,
  lastPriceAt: QUOTE_OBSERVED_AT,
  previousClose: bar.previousClose,
  change: computePriceChange(bar.close, bar.previousClose).amount,
  changePercent: (Number(difference(bar) * 10_000n / moneyToMinor(bar.previousClose)) / 100).toFixed(2),
  open: bar.open,
  high: bar.high,
  low: bar.low,
  volume: bar.volume,
  frequency: tradesOf(bar),
  turnover: bar.turnover,
  isFinal: bar.isFinal,
}])));

const count = (test) => newest.filter(({ bar }) => test(difference(bar))).length;
const total = (read) => newest.reduce((sum, { bar }) => sum + read(bar), 0);

export const marketSummary = deepFreeze({
  sessionDate: newest[0].bar.sessionDate,
  stocks: newest.length,
  advancers: count((change) => change > 0n),
  decliners: count((change) => change < 0n),
  unchanged: count((change) => change === 0n),
  notTraded: 0,
  volume: total((bar) => bar.volume),
  value: minorToMoney(newest.reduce((sum, { bar }) => sum + moneyToMinor(bar.turnover), 0n)),
  frequency: total(tradesOf),
  isFinal: newest.every(({ bar }) => bar.isFinal),
  synthetic: true,
  asOf: MOCK_NOW,
});
