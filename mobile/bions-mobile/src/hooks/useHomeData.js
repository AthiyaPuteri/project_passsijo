import * as accountService from '../services/accountService';
import { getUnreadCount } from '../services/notificationService';
import { listOrders } from '../services/orderService';
import { getWatchlists } from '../services/watchlistService';
import { followRun } from '../store/useAccountStore';
import { useRequest } from './useRequest';

/** Beranda menampilkan beberapa order terbaru; sisanya di tab Order. */
const HOME_ORDER_COUNT = 3;

/**
 * Saldo: kas (daya beli) + kinerja (ekuitas, nilai saham, laba bersih) dalam satu state,
 * karena kartu saldo butuh keduanya.
 *
 * @param {number|null} accountId
 * @param {number} reloadKey
 */
export function useBalance(accountId, reloadKey) {
  return useRequest(
    async (signal) => {
      const [cash, performance] = await Promise.all([
        accountService.getCash(accountId, signal),
        accountService.getPerformance(accountId, signal),
      ]);
      return { cash: followRun(cash), performance };
    },
    `balance:${accountId}`,
    { enabled: accountId != null, reloadKey },
  );
}

/**
 * Semua daftar pantauan milik pengguna, tertua dulu. Array kosong bila pengguna belum punya daftar.
 * @param {number} reloadKey
 */
export function useWatchlists(reloadKey) {
  return useRequest((signal) => getWatchlists(signal), 'watchlists', { reloadKey });
}

/**
 * Order terbaru di run aktif, apa pun statusnya.
 *
 * @param {number|null} accountId
 * @param {number|null} paperRunId
 * @param {number} reloadKey
 */
export function useLatestOrders(accountId, paperRunId, reloadKey) {
  return useRequest(
    async (signal) => {
      const query = { accountId, paperRunId, pageSize: HOME_ORDER_COUNT };
      return (await listOrders(query, signal)).data;
    },
    `latestOrders:${accountId}:${paperRunId}`,
    { enabled: accountId != null && paperRunId != null, reloadKey },
  );
}

/** @param {number} reloadKey */
export function useUnreadCount(reloadKey) {
  return useRequest((signal) => getUnreadCount(signal), 'unread', { reloadKey });
}
