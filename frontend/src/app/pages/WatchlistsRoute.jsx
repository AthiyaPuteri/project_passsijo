import { Link } from 'react-router';
import { WatchlistLinkContext } from '../../features/watchlists/watchlistLinks.js';
import { WatchlistsPage } from '../../features/watchlists/WatchlistsPage.jsx';
import { useWatchlistsPage } from '../../features/watchlists/useWatchlistsPage.js';

const renderLink = (props) => <Link {...props} />;

/**
 * Route element of /app/watchlists (Batch 17b): "Kelola pantauan" with its data. It starts the reads and the actions (useWatchlistsPage: GET /watchlists, the instrument picker's GET /instruments, and
 * the non-trading watchlist writes of Batch 17a) and hands them to the page, which only draws. The route guard has already decided that a signed-in customer is here; when the session ends
 * the layout, and with it every read, goes away. A list is only created when the user presses the button for it, never because this page opened.
 */
export function WatchlistsRoute() {
  const view = useWatchlistsPage();
  return (
    <WatchlistLinkContext.Provider value={renderLink}>
      <WatchlistsPage view={view} />
    </WatchlistLinkContext.Provider>
  );
}
