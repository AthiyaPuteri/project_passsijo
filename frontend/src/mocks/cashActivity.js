import { minorToMoney, moneyToMinor } from '../utils/money.js';
import { orders } from './data/index.js';
import { withDetail } from './orderDetail.js';
import { transfersOf } from './transferLedger.js';

/**
 * GET /accounts/{accountId}/cash/activity: every line of a run's settled cash, newest first, made from what the demo already has: the starting cash, the settled fills of the dataset's orders and the transfers of this page,
 * so the newest `balanceAfter` is the settled cash of the run (cashActivity.test.js).
 */
export function cashActivityOf(run, startingCash) {
  const fills = orders.filter((order) => order.paperRunId === run.paperRunId).flatMap((order) => withDetail(order).fills
    .filter((fill) => fill.settlement?.status === 'SETTLED')
    .map((fill) => {
      const buy = order.side === 'BUY';
      const [value, fees] = [moneyToMinor(fill.value), moneyToMinor(fill.fees)];
      return { type: 'SETTLEMENT', direction: buy ? 'OUT' : 'IN', minor: buy ? value + fees : value - fees, effectiveAt: fill.settlement.settledAt, fill: { fillId: fill.fillId, orderId: order.orderId, side: order.side, symbol: order.symbol } };
    }));
  const moved = transfersOf(run.paperRunId).filter((row) => row.status === 'COMPLETED').map((row) => ({ type: 'TRANSFER', direction: row.direction === 'TOP_UP' ? 'IN' : 'OUT', minor: moneyToMinor(row.amount), effectiveAt: row.completedAt, transfer: { transferId: row.transferId, direction: row.direction } })).reverse();
  const lines = [{ type: 'SEED', direction: 'IN', minor: moneyToMinor(startingCash), effectiveAt: run.startedAt }, ...[...fills, ...moved].sort((a, b) => Date.parse(a.effectiveAt) - Date.parse(b.effectiveAt))];
  let balance = 0n;
  return lines.map(({ minor, ...line }, index) => {
    balance += line.direction === 'IN' ? minor : -minor;
    return { journalId: run.paperRunId * 1000 + index + 1, transfer: null, fill: null, ...line, amount: minorToMoney(minor), balanceAfter: minorToMoney(balance) };
  }).reverse();
}
