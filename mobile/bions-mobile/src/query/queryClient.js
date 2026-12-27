/**
 * Cache data server (guide v1.3 §9.2): TanStack Query. Layar tidak memakainya langsung, tetapi lewat hooks/useRequest.
 *
 * - Data dianggap baru selama 30 detik dan disimpan 5 menit setelah tidak dipakai layar mana pun.
 * - Hanya pembacaan yang gagal karena gangguan sesaat yang dicoba lagi, paling banyak dua kali. Penolakan
 *   (400, 401, 403, 404, 409, 429) dan waktu habis langsung ditampilkan.
 * - Pengiriman (order, dana, masuk) tidak pernah diulang otomatis dan tidak pernah diantrekan saat offline.
 * - Isi cache milik satu sesi: dibuang saat keluar, sesi berakhir, atau pengguna berganti (guide §8.4).
 */
import { QueryClient } from '@tanstack/react-query';
import { deleteSavedPdfs } from '../services/pdfFile';
import { useAuthStore } from '../store/useAuthStore';

export const FRESH_MS = 30_000;
const KEEP_MS = 5 * 60_000;
const MAX_RETRIES = 2;
/** Petunjuk Retry-After yang lebih lama dari ini tidak ditunggu diam-diam; pengguna melihat pesannya. */
const LONGEST_WAIT_S = 5;
const BUSY_CODES = ['DATABASE_BUSY', 'SERVICE_UNAVAILABLE'];

/**
 * Apakah pembacaan yang gagal dicoba lagi.
 * @param {number} failures Kegagalan sebelum ini, mulai dari 0.
 * @param {any} error
 * @returns {boolean}
 */
export function shouldRetryRead(failures, error) {
  if (failures >= MAX_RETRIES) return false;
  if (error?.code === 'NETWORK_ERROR') return true;
  const isBusy = [502, 504].includes(error?.status) || (error?.status === 503 && BUSY_CODES.includes(error.code));
  return isBusy && !(error.retryAfter > LONGEST_WAIT_S);
}

/** 1 detik, lalu 2 detik; tidak lebih cepat dari Retry-After. */
export const retryWait = (failures, error) => Math.max(1000 * 2 ** failures, (error?.retryAfter ?? 0) * 1000);

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: FRESH_MS, gcTime: KEEP_MS, retry: shouldRetryRead, retryDelay: retryWait },
    // gcTime 0: isi formulir (mis. kata sandi) tidak tertinggal di cache setelah selesai.
    mutations: { retry: false, networkMode: 'always', gcTime: 0 },
  },
});

useAuthStore.subscribe((state, previous) => {
  const hasLeft = previous.status === 'signedIn' && state.status !== 'signedIn';
  const isOther = previous.user != null && state.user?.userId !== previous.user.userId;
  if (hasLeft || isOther) queryClient.clear();
  if (state.status === 'signedOut' && previous.status !== 'signedOut') deleteSavedPdfs();
});

/** Data yang berubah setelah order dikirim atau dibatalkan, dan setelah dana virtual ditambah atau ditarik. */
const AFTER = {
  order: ['orders', 'latestOrders', 'order', 'cash', 'balance', 'positions', 'position', 'performance', 'limits'],
  transfer: ['transfers', 'cash', 'balance', 'performance'],
};
const INBOX = ['unread', 'notifications'];

/**
 * Setelah server memastikan sebuah perubahan: data terkait yang sedang dipakai layar dimuat ulang, dan yang hanya
 * tersimpan dibuang, supaya angka lama tidak sempat tampil.
 * @param {keyof typeof AFTER} change
 */
export function refreshAfter(change) {
  const userId = useAuthStore.getState().user?.userId ?? null;
  for (const resource of [...AFTER[change], ...INBOX]) {
    const queryKey = [userId, resource];
    queryClient.removeQueries({ queryKey, type: 'inactive' });
    queryClient.invalidateQueries({ queryKey });
  }
}
