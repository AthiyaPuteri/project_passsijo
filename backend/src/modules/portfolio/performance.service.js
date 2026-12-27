/**
 * Portfolio performance of a run (developer guide 9.9, acceptance case VALUE-01).
 *
 *   GET /api/v1/accounts/{accountId}/performance?paperRunId=
 *
 * Everything (ledger balances, positions and prices) is read in ONE read-only snapshot, so the
 * numbers always belong to the same moment. The formulas live in valuation.rules.js.
 *
 * Valuation price: the newest synthetic last price of each instrument (the price the market
 * simulator last traded at). Each holding reports that price's time and whether it is older than
 * the simulator rule `max_quote_age_seconds` while the market is open (after the close the last price is the price).
 * An instrument without any price makes the valuation incomplete; it is never valued at zero.
 */
import { minorToMoney, moneyToMinor } from '../../shared/money.js';
import { findOwnedRun } from '../accounts/runContext.js';
import { computeValuation, simpleReturnPercent } from './valuation.rules.js';

/** Version of the valuation method, returned with every answer so old screenshots can be explained. */
export const VALUATION_METHOD = 'VAL-1.0';
/** How returnPercent is measured (valuation.rules.js simpleReturnPercent). */
export const RETURN_METHOD = 'RET-SIMPLE-1';

const moneyOrNull = (minor) => (minor === null ? null : minorToMoney(minor));

export function createPerformanceService({ db, positionsRepository, ledgerRepository, marketRepository, loadTradingStatus, accountsRepository, clock, marketConfig }) {
  return {
    async getPerformance({ userId, accountId, paperRunId }) {
      const now = clock.now();
      return db.withReadOnlySnapshot(async (connection) => {
        const run = await findOwnedRun(connection, accountsRepository, { userId, accountId, paperRunId });
        const balances = await ledgerRepository.readRunBalances(connection, run.paperRunId);
        const positions = await positionsRepository.listPositions(connection, run.paperRunId);
        const policy = await marketRepository.findActiveSimulationPolicy(connection);
        const statusNow = await loadTradingStatus(connection, { marketRepository, venueId: marketConfig.venueId, now });

        const holdings = [];
        for (const position of positions.filter((p) => p.totalQuantity > 0)) {
          // One query per held instrument; a run holds a handful of instruments at most.
          const quote = await marketRepository.findLatestQuote(connection, { instrumentId: position.instrumentId, datasetId: marketConfig.datasetId });
          const ageSeconds = quote ? Math.max(0, Math.floor((now.getTime() - new Date(quote.observedAt).getTime()) / 1000)) : null;
          holdings.push({
            instrumentId: position.instrumentId,
            symbol: position.symbol,
            totalQuantity: position.totalQuantity,
            settledQuantity: position.settledQuantity,
            costBasisMinor: moneyToMinor(position.costBasis),
            priceMinor: quote ? moneyToMinor(quote.lastPrice) : null,
            priceAsOf: quote?.observedAt ?? null,
            // Without an active policy freshness cannot be judged, so the price counts as stale.
            isStale: quote ? statusNow(quote.tradingStatus) !== 'CLOSED' && (!policy || ageSeconds > policy.maxQuoteAgeSeconds) : false,
          });
        }

        const result = computeValuation({
          ledger: {
            settledCashNet: balances.SETTLED_CASH,
            receivableNet: balances.RECEIVABLE,
            payableNet: balances.PAYABLE,
            investmentCostNet: balances.INVESTMENT_COST,
            realizedPnlNet: balances.REALIZED_PNL,
            seedOffsetNet: balances.SEED_OFFSET,
          },
          holdings,
        });

        return {
          accountId: run.accountId,
          paperRunId: run.paperRunId,
          currency: 'IDR',
          asOf: now.toISOString(),
          method: VALUATION_METHOD,
          valuationComplete: result.valuationComplete,
          valuationStale: result.valuationStale,
          missingPriceInstrumentIds: result.missingPriceInstrumentIds,
          settledCash: minorToMoney(result.settledCash),
          unsettledSellReceivables: minorToMoney(result.unsettledSellReceivables),
          unsettledBuyPayables: minorToMoney(result.unsettledBuyPayables),
          marketValue: moneyOrNull(result.marketValue),
          totalEquity: moneyOrNull(result.totalEquity),
          netContributions: minorToMoney(result.netContributions),
          netProfitLoss: moneyOrNull(result.netProfitLoss),
          realizedProfitLoss: minorToMoney(result.realizedProfitLoss),
          unrealizedProfitLoss: moneyOrNull(result.unrealizedProfitLoss),
          carryingCost: minorToMoney(result.carryingCost),
          // Simple return on the money paid in (RET-SIMPLE-1, decided 21 Dec 2026); null while the valuation is incomplete.
          returnPercent: simpleReturnPercent(result.netProfitLoss, result.netContributions),
          returnMethod: RETURN_METHOD,
          holdings: result.holdings.map((holding) => ({
            instrumentId: holding.instrumentId,
            symbol: holding.symbol,
            totalQuantity: holding.totalQuantity,
            settledQuantity: holding.settledQuantity,
            price: moneyOrNull(holding.priceMinor),
            priceAsOf: holding.priceAsOf,
            isStale: holding.isStale,
            marketValue: moneyOrNull(holding.marketValueMinor),
            carryingCost: minorToMoney(holding.costBasisMinor),
            unrealizedProfitLoss: moneyOrNull(holding.unrealizedMinor),
          })),
        };
      });
    },
  };
}
