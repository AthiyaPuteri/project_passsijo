import { Link, useSearchParams } from 'react-router';
import { NotificationLinkContext } from '../../features/notifications/notificationLinks.js';
import { NotificationsPage } from '../../features/notifications/NotificationsPage.jsx';
import { useNotificationsPage } from '../../features/notifications/useNotificationsPage.js';
import { notificationFilterSearch, parseNotificationFilters } from '../../utils/notificationFilters.js';

const renderLink = (props) => <Link {...props} />;

/**
 * Route element of /app/notifications (Batch 17c): "Notifikasi" with its data. The filter and the page are part of the address (`?filter=unread&page=2`), so a reload, the back button and a shared link all give the same list;
 * changing one asks the server and nothing of the old page is kept. A new filter starts at page 1. The route guard has already decided that a signed-in customer is here; when the session ends the layout, and with it every read, goes away.
 * The page is DERIVED (no FigCraft screen of its own). In mock mode the notifications come from the mock API (MSW) through the same service; there is no sample data on this route in any mode.
 */
export function NotificationsRoute() {
  const [params, setParams] = useSearchParams();
  const filters = parseNotificationFilters(params);
  const view = useNotificationsPage(filters);
  return (
    <NotificationLinkContext.Provider value={renderLink}>
      <NotificationsPage
        view={view}
        unreadOnly={filters.unreadOnly}
        invalidFilter={filters.invalidFilter}
        onFilterChange={(unreadOnly) => setParams(notificationFilterSearch({ unreadOnly, page: 1 }))}
        onPageChange={(page) => setParams(notificationFilterSearch({ unreadOnly: filters.unreadOnly, page }))}
      />
    </NotificationLinkContext.Provider>
  );
}
