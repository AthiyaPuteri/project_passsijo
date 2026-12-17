import { Link } from 'react-router';
import { DashboardPage } from '../../features/dashboard/DashboardPage.jsx';
import { DashboardLinkContext } from '../../features/dashboard/dashboardLinks.js';
import { useDashboardData } from '../../features/dashboard/useDashboardData.js';

const renderLink = (props) => <Link {...props} />;

/**
 * Route element of /app (Batch 9b): the Beranda with its data. It starts the reads (useDashboardData: one per endpoint of the
 * contract, through the authenticated read transport) and hands the state of each to the page, which only draws it. The route guard
 * has already decided that a signed-in customer is here; when the session ends the layout, and with it every read, goes away.
 */
export function DashboardRoute() {
  const sections = useDashboardData();
  return (
    <DashboardLinkContext.Provider value={renderLink}>
      <DashboardPage sections={sections} />
    </DashboardLinkContext.Provider>
  );
}
