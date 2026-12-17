import { MOCK_NOW, MOCK_TODAY } from './anchor.js';
import { deepFreeze } from './freeze.js';

/**
 * The newest level of each index (GET /api/v1/market/indices). One fictional index, the simulation's composite.
 * Levels have four decimals in the contract (a decimal string, not money).
 *
 * Like the contract says, nothing calculates a new level yet, so the level is OLDER than the newest day with stock prices
 * and `isStale` is true. The closes are the ones the FigCraft "Beranda" frame shows (1.248,37 after 1.228,52).
 *
 * ASUMSI: the code, the name, the methodology text and the session date are invented; the contract gives their shape only.
 */
export const INDEX_SESSION_DATE = '2026-03-02';

export const indices = deepFreeze({
  synthetic: true,
  newestMarketSessionDate: MOCK_TODAY,
  asOf: MOCK_NOW,
  data: [
    {
      indexId: 1,
      code: 'SIMCOMP',
      name: 'Indeks komposit simulasi',
      methodology: 'SIM-INDEX-1.0',
      sessionDate: INDEX_SESSION_DATE,
      open: '1229.1000',
      high: '1250.2000',
      low: '1226.4000',
      close: '1248.3700',
      previousClose: '1228.5200',
      availableAt: '2026-03-02T10:00:00Z',
      isStale: true,
    },
  ],
});
