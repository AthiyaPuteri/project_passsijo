import * as accountService from '../services/accountService';
import * as instrumentService from '../services/instrumentService';
import * as orderService from '../services/orderService';
import { followRun } from '../store/useAccountStore';
import { latestPricedBar, periodRange } from '../utils/market';
import { ORDER_GROUPS } from '../utils/orders';
import { useRequest } from './useRequest';

/** Ukuran halaman daftar saham (frame I1: tombol Sebelumnya/Berikutnya). */
export const INSTRUMENT_PAGE_SIZE = 20;
/** Ukuran halaman daftar order. */
export const ORDER_PAGE_SIZE = 50;

/**
 * Satu order lengkap (GET /orders/{orderId}).
 * @param {number|null} orderId Null: nomor di tautan tidak sah, jadi server tidak dipanggil.
 * @param {number} reloadKey
 */
export function useOrderDetail(orderId, reloadKey) {
  return useRequest((signal) => orderService.getOrder(orderId, signal), `order:${orderId}`, {
    enabled: orderId != null,
    reloadKey,
  });
}

/**
 * Satu halaman order run aktif untuk satu saringan, terbaru dulu. `filter` dan `paperRunId` ikut di hasil,
 * supaya layar tahu data yang masih tampil milik saringan atau run sebelumnya.
 *
 * @param {number|null} accountId
 * @param {number|null} paperRunId
 * @param {'all'|'open'|'done'} filter
 * @param {number} page
 * @param {number} reloadKey
 */
export function useOrderList(accountId, paperRunId, filter, page, reloadKey) {
  return useRequest(
    async (signal) => {
      const query = { accountId, paperRunId, group: ORDER_GROUPS[filter], page, pageSize: ORDER_PAGE_SIZE };
      return { ...(await orderService.listOrders(query, signal)), filter, paperRunId };
    },
    `orders:${accountId}:${paperRunId}:${filter}:${page}`,
    { enabled: accountId != null && paperRunId != null, reloadKey },
  );
}

/**
 * Satu halaman saham beserta quote per baris (umur harga dan status perdagangan hanya ada di /quote).
 * Quote yang gagal dimuat tidak menggagalkan daftar; barisnya menampilkan "Harga belum tersedia".
 * `search` ikut di hasil, supaya layar tahu data yang masih tampil milik pencarian sebelumnya.
 *
 * @param {number} page
 * @param {string} search Kata cari untuk server; kosong = semua saham.
 * @param {number} reloadKey
 * @param {boolean} [enabled=true] false saat daftar lain yang tampil (tidak memuat quote tanpa perlu).
 */
export function useInstrumentPage(page, search, reloadKey, enabled = true) {
  return useRequest(
    async (signal) => {
      const result = await instrumentService.listInstruments(
        { page, pageSize: INSTRUMENT_PAGE_SIZE, q: search },
        signal,
      );
      const quotes = await Promise.allSettled(
        result.data.map((item) => instrumentService.getQuote(item.instrumentId, signal)),
      );
      const items = result.data.map((item, index) => ({
        instrumentId: item.instrumentId,
        symbol: item.symbol,
        name: item.name,
        status: item.status,
        latestDay: item.latestDay ?? null,
        quote: quotes[index].status === 'fulfilled' ? quotes[index].value : null,
      }));
      return { items, search, page: result.page, pageSize: result.pageSize, total: result.total };
    },
    `instruments:${page}:${search}`,
    { reloadKey, enabled },
  );
}

/**
 * Posisi di run aktif (GET /accounts/{id}/positions).
 * @param {number|null} accountId
 * @param {number} reloadKey
 */
export function usePositions(accountId, reloadKey) {
  return useRequest((signal) => accountService.getPositions(accountId, signal), `positions:${accountId}`, {
    enabled: accountId != null,
    reloadKey,
  });
}

/**
 * Ekuitas, laba/rugi, dan nilai per saham (GET /accounts/{id}/performance).
 * @param {number|null} accountId
 * @param {number} reloadKey
 */
export function usePerformance(accountId, reloadKey) {
  return useRequest(
    async (signal) => followRun(await accountService.getPerformance(accountId, signal)),
    `performance:${accountId}`,
    { enabled: accountId != null, reloadKey },
  );
}

/**
 * Bar hari bursa terakhir per saham, untuk persen harian saham tanpa `latestDay` (GET /watchlists tidak
 * mengirimnya). Memuat sebulan bar, supaya libur panjang pun terlewati.
 *
 * @param {number[]} instrumentIds
 * @param {number} reloadKey
 * @returns {{ data: Record<number, import('../services/instrumentService').Bar|null>|null }}
 */
export function useLatestDays(instrumentIds, reloadKey) {
  const range = periodRange('1M');
  const ids = instrumentIds.join(',');
  return useRequest(
    async (signal) => {
      const results = await Promise.allSettled(
        instrumentIds.map((id) => instrumentService.getBars(id, range, signal)),
      );
      return Object.fromEntries(
        instrumentIds.map((id, index) => [id, latestPricedBar(results[index].value)]),
      );
    },
    `latestDays:${ids}:${range.to}`,
    { reloadKey, enabled: instrumentIds.length > 0 },
  );
}
