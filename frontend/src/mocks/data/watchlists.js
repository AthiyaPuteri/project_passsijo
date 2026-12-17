import { MOCK_NOW } from './anchor.js';
import { deepFreeze } from './freeze.js';
import { instruments } from './instruments.js';
import { quotes } from './quotes.js';

/**
 * The customer's watchlists (GET /api/v1/watchlists, schemas Watchlist and WatchlistItem): one fictional list, "Pantauan utama", with the four instruments of the
 * FigCraft strip, each with its newest quote. The quote of an item is the SAME quote the instrument route gives (quotes.js), so a ticker and a detail page can never
 * disagree in the mock. A list belongs to the USER (the contract has no account or run on a watchlist).
 *
 * ASUMSI: the name of the list, the sort order and `addedAt` are invented; the contract gives their shape only. There is no list of watchlist
 * MUTATIONS in the mock: only the read exists (Batch 10d). Which list feeds the ticker is not in the contract (see docs/backend-dependencies.md MKT-12).
 */
const itemOf = (instrument, index) => {
  const quote = quotes.find((item) => item.instrumentId === instrument.instrumentId);
  return {
    instrumentId: instrument.instrumentId,
    symbol: instrument.symbol,
    name: instrument.name,
    status: instrument.status,
    sortOrder: index + 1,
    addedAt: MOCK_NOW,
    quote: quote
      ? { lastPrice: quote.lastPrice, observedAt: quote.observedAt, tradingStatus: quote.tradingStatus, ageSeconds: quote.ageSeconds, isStale: quote.isStale }
      : null,
  };
};

export const watchlists = deepFreeze([
  { watchlistId: 1, name: 'Pantauan utama', createdAt: MOCK_NOW, items: instruments.map(itemOf) },
]);
