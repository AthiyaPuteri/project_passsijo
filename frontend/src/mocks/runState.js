import { cashByRun, freshCash, freshPerformance, performanceByRun, positionsByRun, runs as seededRuns } from './data/index.js';
import { returnPercentOf, shiftMoney, transferDeltaMinor } from './transferLedger.js';

/**
 * The simulation runs of the demo account AS THEY ARE NOW in this page: the dataset's two runs, plus what "Mulai run baru" (POST /accounts/{accountId}/runs, src/mocks/runReset.js) changed. In memory only; loading the page again
 * starts from the dataset, like every other part of the mock.
 *
 * A run started here is EMPTY: the starting cash only (the dataset's `freshCash`), no positions, no orders and no performance history (`freshPerformance`). The run it replaced becomes ARCHIVED with an end time and keeps its data.
 * No other module imports this one's state directly: they read it through the functions below.
 */

let ended = new Map(); // paperRunId -> endedAt (a run replaced in this page)
let started = []; // runs started in this page, oldest first

/** Forgets every run started in this page (tests and the developer controls). */
export function resetRunState() {
  ended = new Map();
  started = [];
}

const asNow = (run) => (ended.has(run.paperRunId) ? { ...run, status: 'ARCHIVED', endedAt: ended.get(run.paperRunId) } : run);

/** Every run of the demo account, oldest first. */
export const runsNow = () => [...seededRuns, ...started].map(asNow);

export const findRunNow = (paperRunId) => runsNow().find((run) => run.paperRunId === paperRunId) ?? null;

export const activeRunNow = () => runsNow().find((run) => run.status === 'ACTIVE') ?? null;

/** Whether the run was started in this page (and so has no data in the dataset). */
export const isStartedHere = (paperRunId) => started.some((run) => run.paperRunId === paperRunId);

/** The demo account with its active run as it is now (the dataset's account names the run that was active when the page loaded). */
export function accountNow(account) {
  const run = activeRunNow();
  return { ...account, activeRun: run ? { paperRunId: run.paperRunId, runNumber: run.runNumber, startedAt: run.startedAt, rulesVersion: run.rulesVersion, cashAvailabilityPolicy: run.cashAvailabilityPolicy } : null };
}

/** Replaces the active run `previous` with a new, empty, ACTIVE run started at `at`. @returns {object} the new run */
export function replaceRun(previous, at) {
  const next = {
    ...previous,
    paperRunId: Math.max(...runsNow().map((run) => run.paperRunId)) + 1,
    runNumber: Math.max(...runsNow().map((run) => run.runNumber ?? 0)) + 1,
    status: 'ACTIVE',
    startedAt: at,
    endedAt: null,
  };
  ended.set(previous.paperRunId, at);
  started.push(next);
  return asNow(next);
}

// A completed top-up adds to the settled cash (and so to what can buy and be withdrawn), to the equity and to the money paid in; a withdrawal takes it away. Profit and loss do not change (openapi.yaml, performance).
const CASH_FIELDS = ['settledCash', 'buyingPower', 'withdrawableCash'];
const PERFORMANCE_FIELDS = ['settledCash', 'totalEquity', 'netContributions'];
const withTransfers = (record, paperRunId, fields) => shiftMoney(record, fields, transferDeltaMinor(paperRunId));
export const cashWithTransfers = (cash, paperRunId) => withTransfers(cash, paperRunId, CASH_FIELDS);
export function performanceWithTransfers(performance, paperRunId) {
  const now = withTransfers(performance, paperRunId, PERFORMANCE_FIELDS);
  return now && { ...now, returnPercent: returnPercentOf(now) };
}

/** The cash of a run before any order placed in this page: the dataset's, or the starting cash of a run started here. */
export function baseCashOf(paperRunId) {
  if (isStartedHere(paperRunId)) return cashWithTransfers(freshCash(paperRunId, findRunNow(paperRunId)?.status ?? 'ACTIVE'), paperRunId);
  const cash = cashByRun[paperRunId];
  return cashWithTransfers(cash && ended.has(paperRunId) ? { ...cash, runStatus: 'ARCHIVED' } : cash, paperRunId);
}

export const basePositionsOf = (paperRunId) => (isStartedHere(paperRunId) ? [] : positionsByRun[paperRunId] ?? []);

export const basePerformanceOf = (paperRunId) => performanceWithTransfers(isStartedHere(paperRunId) ? freshPerformance(paperRunId) : performanceByRun[paperRunId], paperRunId);
