import { resolveDeepLink } from '../../utils/deepLink.js';

/**
 * Pure rules of the notification screens (Batch 17c). No React, no network, no store. Every word comes from a field of the contract (utils/notificationContract.js); nothing is made up.
 */
const CATEGORY_LABEL = Object.freeze({
  ACCOUNT: 'Akun',
  ORDER: 'Order',
  CASH: 'Dana',
  COMMUNITY: 'Komunitas',
  RESEARCH: 'Riset',
  SECURITY: 'Keamanan',
  SUPPORT: 'Bantuan',
  MARKETING: 'Informasi',
});

/**
 * @param {ReturnType<typeof import('../../utils/notificationContract.js').normalizeNotification>} notification
 * @returns {{ id: number, title: string, body: string, categoryLabel: string, createdAt: string, unread: boolean, destination: { to: string, label: string } | null, hadLink: boolean }}
 *   `destination` is where the app may open the link (utils/deepLink.js), or null: a link the app may not open is shown as plain text (`hadLink` says there was one), never as a link.
 */
export function describeNotification(notification) {
  return {
    id: notification.notificationId,
    title: notification.title,
    body: notification.body,
    categoryLabel: CATEGORY_LABEL[notification.category] ?? 'Notifikasi',
    createdAt: notification.createdAt,
    unread: notification.readAt === null,
    destination: resolveDeepLink(notification.deepLink),
    hadLink: notification.deepLink !== null,
  };
}

/** Whether a read-back of a page of notifications proves what a write that was not answered did: 'read', 'unread', 'absent' (not on that page: nothing is proved) or 'unknown' (no read-back). */
export function stateIn(items, notificationId) {
  if (!Array.isArray(items)) return 'unknown';
  const found = items.find((item) => item.notificationId === notificationId);
  if (!found) return 'absent';
  return found.readAt === null ? 'unread' : 'read';
}

/** Words for a failed write. A string, never the server's own text. `kind`: 'read' | 'readAll'. */
export function describeWriteError(error, kind) {
  const status = error?.status ?? null;
  const code = error?.code ?? '';
  if (code === 'NOTIFICATION_NOT_FOUND' || status === 404) return 'Notifikasi tidak ditemukan. Daftar dimuat ulang.';
  if (code === 'TOKEN_EXPIRED') return 'Sesi Anda baru saja kedaluwarsa dan perubahan belum disimpan. Sesi sedang diperbarui; ulangi tindakan Anda.';
  if (code === 'INVALID_RESPONSE') return 'Jawaban server tidak dapat dibaca.';
  if (status === 429) return 'Terlalu banyak permintaan. Coba lagi sebentar lagi.';
  if (status === 401 || status === 403) return 'Perubahan tidak diizinkan untuk sesi ini.';
  return kind === 'readAll' ? 'Notifikasi belum dapat ditandai dibaca semua. Coba lagi.' : 'Notifikasi belum dapat ditandai dibaca. Coba lagi.';
}

/** The badge text for an unread count: the number up to 99, then "99+". */
export const badgeText = (count) => (count > 99 ? '99+' : String(count));
