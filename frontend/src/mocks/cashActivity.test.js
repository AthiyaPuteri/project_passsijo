import { afterEach, describe, expect, it } from 'vitest';
import { cashActivityOf } from './cashActivity.js';
import { STARTING_CASH } from './data/anchor.js';
import { runs } from './data/index.js';
import { baseCashOf } from './runState.js';
import { recordTransfer, resetTransferLedger } from './transferLedger.js';

afterEach(resetTransferLedger);

describe('the cash history of the demo runs', () => {
  it('starts with the starting cash and ends at the settled cash of the run, a transfer of this page included', () => {
    const active = runs.find((run) => run.status === 'ACTIVE');
    recordTransfer(active.paperRunId, { transferId: 5001, direction: 'WITHDRAW', amount: '1000.00', status: 'COMPLETED', completedAt: '2026-12-10T07:06:00Z' });
    for (const run of runs) {
      const lines = cashActivityOf(run, STARTING_CASH);
      expect(lines.at(-1)).toMatchObject({ type: 'SEED', amount: STARTING_CASH, balanceAfter: STARTING_CASH });
      expect(lines[0].balanceAfter).toBe(baseCashOf(run.paperRunId).settledCash);
    }
    expect(cashActivityOf(active, STARTING_CASH).map((line) => line.type)).toEqual(['TRANSFER', 'SETTLEMENT', 'SEED']);
  });
});
