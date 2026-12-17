import { moneyToMinor, minorToMoney } from '../../utils/money.js';
import { MOCK_NOW, QUOTE_OBSERVED_AT } from './anchor.js';
import { barsByInstrument } from './bars.js';
import { deepFreeze } from './freeze.js';
import { TICK_SIZES, instruments } from './instruments.js';

/**
 * Newest synthetic quote of every instrument (GET /api/v1/instruments/{id}/quote, schema Quote).
 *
 * The last price is the close of today's (open) bar, so quotes and bars can never disagree.
 * The contract has NO price-change or percentage field on a quote: a change is read from the bars
 * (`previousClose`) and calculated with exact money arithmetic by the feature that needs it.
 *
 * ASUMSI: bid/ask are one price step below/above the last price; quoteId and sourceSequence are invented;
 * datasetName is a fictional name; maxQuoteAgeSeconds is 300.
 */
export const quotes = deepFreeze(
  instruments.map(({ instrumentId, symbol }) => {
    const bars = barsByInstrument[instrumentId];
    const lastPrice = bars[bars.length - 1].close;
    const tick = moneyToMinor(TICK_SIZES[instrumentId]);
    const last = moneyToMinor(lastPrice);
    return {
      instrumentId,
      symbol,
      quoteId: 9000 + instrumentId,
      observedAt: QUOTE_OBSERVED_AT,
      lastPrice,
      bidPrice: minorToMoney(last - tick),
      askPrice: minorToMoney(last + tick),
      tradingStatus: 'TRADING',
      sourceSequence: 70_000 + instrumentId,
      dataMode: 'SYNTHETIC',
      datasetName: 'bions-demo-sintetis',
      synthetic: true,
      ageSeconds: (Date.parse(MOCK_NOW) - Date.parse(QUOTE_OBSERVED_AT)) / 1000,
      isStale: false,
      maxQuoteAgeSeconds: 300,
      asOf: MOCK_NOW,
    };
  }),
);

export function findQuote(instrumentId) {
  return quotes.find((quote) => quote.instrumentId === instrumentId) ?? null;
}
