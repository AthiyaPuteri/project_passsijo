import { Link, useSearchParams } from 'react-router';
import { MarketLinkContext } from '../../features/market/marketLinks.js';
import { MarketPage } from '../../features/market/MarketPage.jsx';
import { useMarketPage } from '../../features/market/useMarketPage.js';
import { parsePageParam } from '../../utils/pageParam.js';

const renderLink = (props) => <Link {...props} />;

/**
 * Route element of /app/market (Batch 10b): Pasar with its data. The page is part of the address, so the list survives a reload, the back button returns to the page
 * you left, and a link can be shared; changing it asks the server for that page (the contract pages on the server) and nothing of the old page is kept. The route
 * guard has already decided that a signed-in customer is here; when the session ends the layout, and with it every read, goes away.
 */
export function MarketRoute() {
  const [params, setParams] = useSearchParams();
  const page = parsePageParam(params.get('page'));
  const data = useMarketPage(page);
  const onPageChange = (next) => setParams(next <= 1 ? {} : { page: String(next) });
  return (
    <MarketLinkContext.Provider value={renderLink}>
      <MarketPage hero={data.hero} indices={data.indices} list={data.list} page={page} onPageChange={onPageChange} />
    </MarketLinkContext.Provider>
  );
}
