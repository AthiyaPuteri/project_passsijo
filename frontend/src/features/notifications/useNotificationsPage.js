import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getNotificationApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { describeNotification } from './notificationModel.js';
import { useNotificationFeedContext } from './notificationContext.js';
import { useNotificationWrites } from './useNotificationWrites.js';

/** Rows of one page (the contract allows 1..100). */
export const NOTIFICATIONS_PAGE_SIZE = 10;

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/**
 * The data and actions of /app/notifications (Batch 17c; derived from FigCraft s44 and s24, there is no s-screen of its own):
 *   GET /notifications?[unreadOnly]&page&pageSize   ONE page, with the server's unread count of ALL notifications
 *   writes                                          mark one / mark all as read (useNotificationWrites)
 *
 * The read is keyed by the filter and the page AND by the authentication generation (a notification belongs to the user): changing any of them aborts it and clears its data, and an answer for another one is dropped. After a
 * write this page and the bell (the layout's feed) both read again; when the BELL changed something the page reads again without clearing what it shows (`revision`). No timer, no polling, no cache.
 *
 * @param {{ unreadOnly: boolean, page: number }} filters the filters of the address (utils/notificationFilters.js)
 */
export function useNotificationsPage({ unreadOnly, page }) {
  const api = getNotificationApi();
  const feed = useNotificationFeedContext();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const read = useReadResource(({ signal }) => api.listNotifications({ unreadOnly, page, pageSize: NOTIFICATIONS_PAGE_SIZE, signal }), {
    key: `notifications:page:${unreadOnly ? 'unread' : 'all'}:${page}`,
    context: authContext,
    getContext: authContextNow,
  });
  const readFresh = useCallback((signal) => api.listNotifications({ unreadOnly, page, pageSize: NOTIFICATIONS_PAGE_SIZE, signal }), [api, unreadOnly, page]);
  const feedRefresh = feed?.refresh;
  const writes = useNotificationWrites({ refresh: read.refresh, readFresh, afterWrite: feedRefresh });

  // the bell changed something: read again, keeping what is shown until the answer comes
  const revision = feed?.revision ?? 0;
  const seen = useRef(revision);
  const { refresh } = read;
  useEffect(() => {
    if (seen.current === revision) return;
    seen.current = revision;
    refresh();
  }, [revision, refresh]);

  const view = useMemo(() => {
    const base = { stale: false, error: null, retry: read.refresh, retrying: read.isLoading };
    if (read.error && !read.hasLoaded) return { ...base, status: 'error', error: read.error, errorMessage: describeSectionError(read.error), data: null, unreadCount: null };
    if (!read.hasLoaded) return { ...base, status: 'loading', data: null, unreadCount: null };
    const { items, pageSize, total, unreadCount } = read.data;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const data = { rows: items.map(describeNotification), page, pageCount, total, from: items.length > 0 ? (page - 1) * pageSize + 1 : 0, to: items.length > 0 ? (page - 1) * pageSize + items.length : 0 };
    let status = 'ready';
    let reason = null;
    if (total === 0) {
      status = 'empty';
      reason = unreadOnly ? 'filtered' : 'none';
    } else if (items.length === 0) {
      status = 'empty';
      reason = 'range';
    }
    return { ...base, status, reason, stale: read.isStale, data, unreadCount };
  }, [read, page, unreadOnly]);

  return { list: view, busy: writes.busy, notice: writes.notice, onDismissNotice: writes.clearNotice, onRecheck: writes.recheck, onMarkRead: (item) => writes.markRead({ notificationId: item.id }), onMarkAllRead: writes.markAllRead };
}
