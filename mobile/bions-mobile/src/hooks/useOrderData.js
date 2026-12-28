import * as accountService from '../services/accountService';
import * as instrumentService from '../services/instrumentService';
import * as orderService from '../services/orderService';
import { loadPendingOrder } from '../services/pendingOrderStorage';
import { followRun } from '../store/useAccountStore';
import { barForDate, jakartaDate } from '../utils/market';
import { activePriceLimits } from '../utils/orderValidation';
import { useRequest } from './useRequest';

/**
 * Kas dan daya beli akun aktif (GET /accounts/{id}/cash).
 * @param {number|null} accountId
 * @param {number} reloadKey
 */
export function useCash(accountId, reloadKey) {
  return useRequest(async (signal) => followRun(await accountService.getCash(accountId, signal)), `cash:${accountId}`, {
    enabled: accountId != null,
    reloadKey,
  });
}

/**
 * Bar hari ini saja (untuk batas harga lowerLimit/upperLimit). Null bila belum ada bar hari ini.
 * @param {number} instrumentId
 * @param {number} reloadKey
 */
export function useTodayBar(instrumentId, reloadKey) {
  const today = jakartaDate();
  return useRequest(
    async (signal) => barForDate(await instrumentService.getBars(instrumentId, { from: today, to: today }, signal), today),
    `todayBar:${instrumentId}:${today}`,
    { reloadKey },
  );
}

/**
 * Batas harga sesi yang akan menerima order sekarang. Selama bursa belum tutup itu ada di bar hari ini; di luar
 * itu (libur, setelah tutup) order masuk ke hari bursa berikutnya, yang batasnya hanya dikirim server di
 * GET /orders/estimate. App tidak menghitungnya sendiri: estimasi diminta untuk 1 lot di harga terakhir, dan
 * bila server menolaknya (mis. daya beli kurang) hasilnya null dan batas tetap dicek server saat Tinjau.
 *
 * @param {{ accountId: number|null, paperRunId: number|null, instrumentId: number, side: 'BUY'|'SELL',
 *   lotSize: number|undefined, lastPrice: string|null, todayBar: any, bars: ReturnType<typeof useRequest>,
 *   session: ReturnType<typeof useRequest> }} input `bars`: request asal `todayBar`.
 * @param {number} reloadKey
 * @returns {{ lower: string, upper: string, sessionDate: string } | null}
 */
export function useSessionLimits(input, reloadKey) {
  const { accountId, paperRunId, instrumentId, side, lotSize, lastPrice, todayBar, bars, session } = input;
  const today = activePriceLimits(todayBar, session.data?.closesAt);
  const isAnswered = [bars, session].every((request) => request.updatedAt != null || request.error);
  const isReady = isAnswered && accountId != null && paperRunId != null && Boolean(lotSize) && lastPrice != null;
  const estimate = useRequest(
    (signal) =>
      orderService.estimateOrder(
        { accountId, paperRunId, instrumentId, side, quantity: lotSize, limitPrice: lastPrice },
        signal,
      ),
    `limits:${accountId}:${paperRunId}:${instrumentId}:${side}`,
    { enabled: !today && isReady, reloadKey, isOneTime: true },
  );
  return today ?? activePriceLimits(estimate.data, estimate.data?.expiresAt);
}

/**
 * Estimasi order dari server (GET /orders/estimate). Dimuat ulang saat niat atau run berubah.
 * @param {import('../services/orderService').PlaceOrderRequest|null} order Null: tunggu konteks akun.
 * @param {number} reloadKey
 */
export function useOrderEstimate(order, reloadKey) {
  const key = order
    ? `estimate:${order.accountId}:${order.paperRunId}:${order.instrumentId}:${order.side}:${order.quantity}:${order.limitPrice}`
    : 'estimate:none';
  return useRequest((signal) => orderService.estimateOrder(order, signal), key, {
    enabled: order != null,
    reloadKey,
    isOneTime: true,
  });
}

/**
 * Niat order tersimpan yang hasilnya belum pasti, milik pengguna ini. Null bila tidak ada.
 * @param {number|null} userId
 * @param {number} reloadKey
 */
export function usePendingOrder(userId, reloadKey) {
  return useRequest(() => loadPendingOrder(userId), `pendingOrder:${userId}`, {
    isLocal: true,
    enabled: userId != null,
    reloadKey,
  });
}
