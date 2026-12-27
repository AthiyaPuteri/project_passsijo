import { MOCK_NOW, MOCK_TODAY } from './anchor.js';
import { weekdaysUntil } from './bars.js';
import { deepFreeze } from './freeze.js';

/**
 * The newest level of each index (GET /api/v1/market/indices). One fictional index, the simulation's composite.
 * Levels have four decimals in the contract (a decimal string, not money).
 *
 * The server computes a level every trading day, so the newest level is of today. The last two closes are the ones the FigCraft "Beranda" frame shows (1.248,37 after 1.228,52).
 *
 * ASUMSI: the code, the name, the methodology text and the session date are invented; the contract gives their shape only.
 */
export const INDEX_SESSION_DATE = MOCK_TODAY;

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
      availableAt: MOCK_NOW,
      isStale: false,
    },
  ],
});

const YEAR = weekdaysUntil(MOCK_TODAY, '2025-12-11');
const wave = (day) => day * 0.42 + 18 * Math.sin(day / 9) + 7 * Math.sin(day / 2.3);

/** The index's year of closing levels (GET /market/indices/{id}/bars): an invented, smooth series that ends on the two closes above. */
export const indexBars = deepFreeze(YEAR.map((sessionDate, day) => {
  const closeOf = (at) => (at === YEAR.length - 1 ? indices.data[0].close : (1228.52 + wave(at - (YEAR.length - 2))).toFixed(4));
  return { sessionDate, open: null, high: null, low: null, close: closeOf(day), previousClose: day === 0 ? null : closeOf(day - 1), revisionNo: 1, availableAt: MOCK_NOW };
}));
