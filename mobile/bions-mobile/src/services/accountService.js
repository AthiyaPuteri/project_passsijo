/** Endpoint akun dan saldo sesuai backend/docs/openapi.yaml (0.11.0). */
import { request } from './apiClient';
import { requireList } from './requireReply';

/**
 * @typedef {{ paperRunId: number, runNumber: number, startedAt: string }} ActiveRun
 * @typedef {{ accountId: number, label: string, mode: string, status: string, activeRun: ActiveRun | null }} Account
 * @typedef {{ settledCash: string, buyingPower: string, reservedForBuyOrders: string,
 *   withdrawableCash: string, asOf: string }} Cash
 * @typedef {{ instrumentId: number, symbol: string, totalQuantity: number, settledQuantity: number,
 *   price: string|null, priceAsOf: string|null, isStale: boolean, marketValue: string|null,
 *   carryingCost: string, unrealizedProfitLoss: string|null }} Holding
 * @typedef {{ totalEquity: string|null, marketValue: string|null, netProfitLoss: string|null, returnPercent: string|null,
 *   valuationStale: boolean, valuationComplete: boolean, asOf: string, settledCash: string,
 *   unsettledSellReceivables: string, unsettledBuyPayables: string, realizedProfitLoss: string,
 *   unrealizedProfitLoss: string|null, netContributions: string, holdings: Holding[] }} Performance `netContributions`:
 *   modal awal + dana ditambah − dana ditarik.
 */

/** @returns {Promise<Account[]>} Akun milik pengguna. Run aktif ada di `activeRun`. */
export async function getAccounts(signal) {
  return requireList(await request('/accounts', { signal })).data;
}

/**
 * Semua run milik satu akun (GET /accounts/{id}), untuk menampilkan nomor run lama di Dokumen.
 * @returns {Promise<Array<{ paperRunId: number, runNumber: number }>>}
 */
export async function getRuns(accountId, signal) {
  const body = await request(`/accounts/${accountId}`, { signal });
  return body?.runs ?? [];
}

/** @returns {Promise<Cash>} */
export function getCash(accountId, signal) {
  return request(`/accounts/${accountId}/cash`, { signal });
}

/**
 * @returns {Promise<Performance>} `returnPercent` = laba bersih ÷ dana yang disetor × 100, tanpa bobot waktu;
 *   null bila sebagian saham belum punya harga atau belum ada dana.
 */
export function getPerformance(accountId, signal) {
  return request(`/accounts/${accountId}/performance`, { signal });
}

/**
 * @typedef {{ positionId: number, instrumentId: number, symbol: string, name: string, totalQuantity: number,
 *   settledQuantity: number, reservedForSell: number, sellableQuantity: number, averageCost: string|null,
 *   pendingSettlements?: Array<{ side: 'BUY'|'SELL', quantity: number, grossValue: string, dueAt: string }> }} Position
 */

/** @returns {Promise<Position[]>} Posisi di run aktif. */
export async function getPositions(accountId, signal) {
  return requireList(await request(`/accounts/${accountId}/positions`, { signal })).data;
}
