import { deepFreeze } from './freeze.js';
import { ACCOUNT_ID } from './anchor.js';
import { activeRun } from './runs.js';

/** The demo user's paper account (schema Account). One account, a simulation only (mode PAPER). */
export const account = deepFreeze({
  accountId: ACCOUNT_ID,
  label: 'Akun simulasi utama',
  mode: 'PAPER',
  currency: 'IDR',
  status: 'ACTIVE',
  createdAt: '2026-11-01T02:00:00Z',
  activeRun: {
    paperRunId: activeRun.paperRunId,
    runNumber: activeRun.runNumber,
    startedAt: activeRun.startedAt,
    rulesVersion: activeRun.rulesVersion,
    cashAvailabilityPolicy: activeRun.cashAvailabilityPolicy,
  },
});

export const accounts = deepFreeze([account]);

export function findAccount(accountId) {
  return accounts.find((item) => item.accountId === accountId) ?? null;
}
