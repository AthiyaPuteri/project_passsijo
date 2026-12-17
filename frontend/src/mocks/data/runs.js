import { deepFreeze } from './freeze.js';
import { ACTIVE_RUN_ID, ARCHIVED_RUN_ID } from './anchor.js';

/**
 * Simulation runs of the demo account (schema Run). The contract has no route that lists runs:
 * they come with GET /api/v1/accounts/{accountId}.
 *
 * ASUMSI: engineVersion values and the rulesVersion of the archived run are invented
 * (the schema only gives "SIM-RULES-1.2" as an example of rulesVersion).
 */
export const runs = deepFreeze([
  {
    paperRunId: ARCHIVED_RUN_ID,
    runNumber: 1,
    status: 'ARCHIVED',
    startedAt: '2026-11-01T02:00:00Z',
    endedAt: '2026-12-01T01:59:00Z',
    rulesVersion: 'SIM-RULES-1.1',
    engineVersion: 'SIM-ENGINE-0.9',
    cashAvailabilityPolicy: 'SETTLED_ONLY',
  },
  {
    paperRunId: ACTIVE_RUN_ID,
    runNumber: 2,
    status: 'ACTIVE',
    startedAt: '2026-12-01T02:00:00Z',
    endedAt: null,
    rulesVersion: 'SIM-RULES-1.2',
    engineVersion: 'SIM-ENGINE-1.0',
    cashAvailabilityPolicy: 'SETTLED_ONLY',
  },
]);

export function findRun(paperRunId) {
  return runs.find((run) => run.paperRunId === paperRunId) ?? null;
}

export const activeRun = runs.find((run) => run.status === 'ACTIVE');
