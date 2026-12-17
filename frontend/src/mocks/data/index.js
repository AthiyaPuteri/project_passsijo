import { account, accounts, findAccount } from './accounts.js';
import { ACCOUNT_ID, ACTIVE_RUN_ID, ARCHIVED_RUN_ID, MOCK_NOW, MOCK_TODAY } from './anchor.js';
import { BARS_AS_OF, TRADING_DAYS, barsByInstrument } from './bars.js';
import { feed } from './community.js';
import { UNAVAILABLE_FILE_DOCUMENT_ID, documents, findDocument } from './documents.js';
import { cashByRun, freshCash } from './cash.js';
import { INDEX_SESSION_DATE, indices } from './indices.js';
import { TICK_SIZES, findInstrument, instruments } from './instruments.js';
import { ORDER_STATUSES, findOrder, orders } from './orders.js';
import { freshPerformance, performanceByRun } from './performance.js';
import { positionsByRun } from './positions.js';
import { research } from './research.js';
import { priceLimitsFor } from './priceRules.js';
import { findQuote, quotes } from './quotes.js';
import { activeRun, findRun, runs } from './runs.js';
import { user } from './users.js';
import { watchlists } from './watchlists.js';

/** The whole dataset in one place (everything is frozen). */
export {
  ACCOUNT_ID,
  ACTIVE_RUN_ID,
  ARCHIVED_RUN_ID,
  BARS_AS_OF,
  MOCK_NOW,
  MOCK_TODAY,
  ORDER_STATUSES,
  UNAVAILABLE_FILE_DOCUMENT_ID,
  TRADING_DAYS,
  account,
  accounts,
  activeRun,
  barsByInstrument,
  cashByRun,
  findAccount,
  findInstrument,
  findOrder,
  findQuote,
  findRun,
  freshCash,
  freshPerformance,
  documents,
  feed,
  findDocument,
  INDEX_SESSION_DATE,
  indices,
  research,
  instruments,
  orders,
  performanceByRun,
  positionsByRun,
  quotes,
  runs,
  user,
  watchlists,
};

/**
 * One instrument for the single-instrument route: the list fields plus the two rules in force.
 *
 * ASUMSI: the shapes of priceStepRules and priceLimit are NOT DOCUMENTED (the schema only says "object").
 * priceStepRules is { tickSize }; priceLimit reuses the field names of a bar: { lowerLimit, upperLimit }.
 * Nothing may depend on them before Batch 22 verifies them.
 */
export function instrumentDetail(instrumentId) {
  const base = findInstrument(instrumentId);
  if (!base) return null;
  const todayBar = barsByInstrument[instrumentId].at(-1);
  return {
    ...base,
    priceStepRules: { tickSize: TICK_SIZES[instrumentId] },
    priceLimit: priceLimitsFor(todayBar.previousClose, TICK_SIZES[instrumentId]),
  };
}
