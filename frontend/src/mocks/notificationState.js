import { notifications as seed } from './data/index.js';
import { MOCK_NOW } from './data/anchor.js';

/**
 * The state of the mock notifications (Batch 17c): the mutable part of the mock dataset besides the order simulation and the watchlists. It follows the OpenAPI (backend/docs/openapi.yaml, read only): the list is
 * newest first, `unreadOnly` keeps the unread ones, `unreadCount` is ALL the user's unread notifications (not only the page), reading one again keeps its first read time, and read-all answers how many it changed.
 * A notification belongs to the user, not to an account or run. Reset after every test (test/mockServer.js) and by `bionsMock.resetNotifications()` in the browser.
 *
 * ASUMSI (not in the contract): the read time of a notification the mock marks (the snapshot moment), and `updated` counting only the notifications that were unread.
 */
const clone = (value) => structuredClone(value);
let items = clone(seed);

export function resetNotificationMock({ empty = false, items: initial } = {}) {
  items = initial ? clone(initial) : empty ? [] : clone(seed);
}

/** @returns {{ data: object[], page: number, pageSize: number, total: number, unreadCount: number }} */
export function listNotifications({ unreadOnly = false, page, pageSize }) {
  const unreadCount = items.filter((item) => item.readAt === null).length;
  const rows = [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.notificationId - a.notificationId).filter((item) => !unreadOnly || item.readAt === null);
  const start = (page - 1) * pageSize;
  return { data: clone(rows.slice(start, start + pageSize)), page, pageSize, total: rows.length, unreadCount };
}

/** @returns {object | null} the notification, or null when it does not exist */
export function markNotificationRead(notificationId) {
  const found = items.find((item) => item.notificationId === notificationId);
  if (!found) return null;
  found.readAt ??= MOCK_NOW; // reading it again keeps the first read time
  return clone(found);
}

/** @returns {number} how many were changed */
export function markAllNotificationsRead() {
  const unread = items.filter((item) => item.readAt === null);
  unread.forEach((item) => { item.readAt = MOCK_NOW; });
  return unread.length;
}

/** Tests and the browser console: add a notification as the server would (newest first). */
export function addNotification(fields) {
  const nextId = items.reduce((max, item) => Math.max(max, item.notificationId), 0) + 1;
  items.push({ notificationId: nextId, type: 'ACCOUNT_NOTICE', category: 'ACCOUNT', title: 'Notifikasi baru', body: '', deepLink: null, readAt: null, createdAt: MOCK_NOW, ...fields });
  return nextId;
}
