import { useCallback, useMemo, useState } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getNotificationApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeNotification } from './notificationModel.js';
import { useNotificationWrites } from './useNotificationWrites.js';

/** The notifications the bell lists (the newest). The unread count is the server's, for ALL notifications. */
export const FEED_PAGE_SIZE = 6;

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/**
 * The notifications of the signed-in customer for the customer layout (Batch 17c, decision K9): ONE read, GET /notifications (page 1), which carries the newest notifications and the server's `unreadCount`.
 * It is read:
 *   - when the layout mounts (this hook's first read),
 *   - when the bell's panel is opened (the menu calls `refresh`),
 *   - after a write that was not a session change (useNotificationWrites; `revision` tells the page to read again).
 * There is NO timer, no polling, no push, no SSE, no browser permission: a notification that arrives while nobody does any of the above is seen at the next one. The read is keyed by the authentication generation only
 * (a notification belongs to the user, not to an account or run): when the session changes it is aborted, its data cleared, and a late answer is dropped. A refresh that is replaced by a newer one never overwrites it.
 * The badge shows the server's number; while it is not known (loading, failed) it shows nothing, never "0".
 */
export function useNotificationFeed() {
  const api = getNotificationApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const read = useReadResource(({ signal }) => api.listNotifications({ page: 1, pageSize: FEED_PAGE_SIZE, signal }), { key: 'notifications:feed', context: authContext, getContext: authContextNow });
  const [revision, setRevision] = useState(0);
  const readFresh = useCallback((signal) => api.listNotifications({ page: 1, pageSize: FEED_PAGE_SIZE, signal }), [api]);
  const afterWrite = useCallback(() => setRevision((value) => value + 1), []);
  const writes = useNotificationWrites({ refresh: read.refresh, readFresh, afterWrite });

  return useMemo(() => {
    let section;
    if (read.hasLoaded) {
      section = { status: read.data.items.length === 0 ? 'empty' : 'ready', items: read.data.items.map(describeNotification), unreadCount: read.data.unreadCount, total: read.data.total, stale: read.isStale };
    } else if (read.error) section = { status: 'error', items: [], unreadCount: null, error: read.error, stale: false };
    else section = { status: 'loading', items: [], unreadCount: null, stale: false };
    return { section: { ...section, retry: read.refresh, retrying: read.isLoading }, revision, refresh: read.refresh, writes };
  }, [read, revision, writes]);
}
