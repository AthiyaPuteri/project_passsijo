import { Link } from 'react-router';
import { PortfolioLinkContext } from '../../features/portfolio/portfolioLinks.js';
import { PortfolioPage } from '../../features/portfolio/PortfolioPage.jsx';
import { usePortfolio } from '../../features/portfolio/usePortfolio.js';

const renderLink = (props) => <Link {...props} />;

/**
 * Route element of /app/portfolio (Batch 12b): the Portofolio with its data. It starts the reads (usePortfolio: one per endpoint of the contract, through the authenticated read transport) and hands the
 * state of each to the page, which only draws it. The route guard has already decided that a signed-in customer is here; when the session ends the layout, and with it every read, goes away. There is no sample
 * data on this route in any mode: in mock mode the figures come from the mock API (MSW) through the same service.
 */
export function PortfolioRoute() {
  const view = usePortfolio();
  return (
    <PortfolioLinkContext.Provider value={renderLink}>
      <PortfolioPage view={view} />
    </PortfolioLinkContext.Provider>
  );
}
