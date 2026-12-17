import { ACCOUNT_ID, ACTIVE_RUN_ID, ARCHIVED_RUN_ID, MOCK_NOW, STARTING_CASH } from './anchor.js';
import { deepFreeze } from './freeze.js';

/**
 * Cash and buying power of the two runs (GET /api/v1/accounts/{accountId}/cash, schema CashView).
 * Consistent with the order ledger in orders.js; data.test.js proves it with exact BigInt arithmetic.
 */

/**
 * buyingPower = settledCash - reservedForBuyOrders - unsettledBuyPayables - pendingWithdrawals.
 * ASUMSI: withdrawableCash equals buyingPower (its formula is not in the contract).
 */
export const cashByRun = deepFreeze({
  [ARCHIVED_RUN_ID]: {
    accountId: ACCOUNT_ID,
    paperRunId: ARCHIVED_RUN_ID,
    runStatus: 'ARCHIVED',
    currency: 'IDR',
    settledCash: '10005091.00',
    reservedForBuyOrders: '0.00',
    unsettledBuyPayables: '0.00',
    unsettledSellReceivables: '0.00',
    pendingWithdrawals: '0.00',
    buyingPower: '10005091.00',
    withdrawableCash: '10005091.00',
    asOf: MOCK_NOW,
  },
  [ACTIVE_RUN_ID]: {
    accountId: ACCOUNT_ID,
    paperRunId: ACTIVE_RUN_ID,
    runStatus: 'ACTIVE',
    currency: 'IDR',
    settledCash: '4992500.00',
    reservedForBuyOrders: '1316972.50', // orders 7 (open part), 9, 10, 11
    unsettledBuyPayables: '248372.00', // order 7, filled part
    unsettledSellReceivables: '0.00',
    pendingWithdrawals: '0.00',
    buyingPower: '3427155.50',
    withdrawableCash: '3427155.50',
    asOf: MOCK_NOW,
  },
});

/** The "empty" state of cash: a fresh run with only its starting cash. */
export function freshCash(paperRunId, runStatus) {
  return {
    accountId: ACCOUNT_ID,
    paperRunId,
    runStatus,
    currency: 'IDR',
    settledCash: STARTING_CASH,
    reservedForBuyOrders: '0.00',
    unsettledBuyPayables: '0.00',
    unsettledSellReceivables: '0.00',
    pendingWithdrawals: '0.00',
    buyingPower: STARTING_CASH,
    withdrawableCash: STARTING_CASH,
    asOf: MOCK_NOW,
  };
}

