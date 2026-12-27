import { minorToMoney, moneyToMinor } from '../utils/money.js';

/**
 * The virtual top-ups and withdrawals made against the mock API in THIS page (POST /accounts/{id}/transfers, handlers/transfers.js), per run. In memory only: loading the page again starts from the dataset,
 * which has no transfers of its own. It imports nothing of the mock, so the run state (runState.js) can add what moved to the cash and the performance of a run without a cycle.
 */
let transfers = []; // { paperRunId, row }, oldest first

/** Forgets every transfer (tests and the developer controls). */
export function resetTransferLedger() {
  transfers = [];
}

export function recordTransfer(paperRunId, row) {
  transfers.push({ paperRunId, row });
}

/** The transfers of a run, newest first. */
export const transfersOf = (paperRunId) => transfers.filter((item) => item.paperRunId === paperRunId).map((item) => item.row).reverse();

export const nextTransferId = () => 5001 + transfers.length;

/** What the COMPLETED transfers of a run moved, in sen: top-ups in, withdrawals out. */
export function transferDeltaMinor(paperRunId) {
  let delta = 0n;
  for (const { paperRunId: run, row } of transfers) {
    if (run !== paperRunId || row.status !== 'COMPLETED') continue;
    delta += row.direction === 'TOP_UP' ? moneyToMinor(row.amount) : -moneyToMinor(row.amount);
  }
  return delta;
}

/** The completed top-ups of a run, in sen (the mock has one business day, so this is "today"). */
export function topUpsMinor(paperRunId) {
  return transfers.filter((item) => item.paperRunId === paperRunId && item.row.status === 'COMPLETED' && item.row.direction === 'TOP_UP').reduce((sum, item) => sum + moneyToMinor(item.row.amount), 0n);
}

/** The simple return of a performance answer: net profit or loss over what was paid in, in percent, rounded half away from zero (as the backend's valuation.rules.js). */
export function returnPercentOf({ netProfitLoss, netContributions }) {
  const [profit, paid] = [moneyToMinor(netProfitLoss), moneyToMinor(netContributions)];
  if (paid <= 0n) return null;
  return minorToMoney((profit * 20000n + (profit >= 0n ? paid : -paid)) / (2n * paid));
}

/** Adds `delta` sen to the named money fields of `record` (fields that are null stay null). */
export function shiftMoney(record, names, delta) {
  if (!record || delta === 0n) return record;
  const next = { ...record };
  for (const name of names) if (typeof next[name] === 'string') next[name] = minorToMoney(moneyToMinor(next[name]) + delta);
  return next;
}
