import { useSearchParams } from 'react-router';
import { OrdersLinkContext } from '../../features/orders/ordersLinks.js';
import { OrdersPage } from '../../features/orders/OrdersPage.jsx';
import { useOrdersPage } from '../../features/orders/useOrdersPage.js';
import { orderFilterSearch, parseOrderFilters } from '../../utils/orderFilters.js';
import { ListLink } from '../ReturnLink.jsx';

const renderLink = (props) => <ListLink {...props} />;

/**
 * Route element of /app/orders (Batch 11b): the order list with its data. The filters are part of the address (`?status=FILLED&page=2`), so a reload, the back and forward buttons and a shared
 * link all give the same list; changing one asks the server (the contract filters and pages on the server) and nothing of the old page or filter is kept. A new status starts at page 1.
 * The route guard has already decided that a signed-in customer is here; when the session ends the layout, and with it every read, goes away.
 */
export function OrdersRoute() {
  const [params, setParams] = useSearchParams();
  const filters = parseOrderFilters(params);
  const data = useOrdersPage(filters);
  return (
    <OrdersLinkContext.Provider value={renderLink}>
      <OrdersPage
        hero={data.hero}
        list={data.list}
        page={filters.page}
        status={filters.status}
        group={filters.group}
        invalidStatus={filters.invalidStatus}
        onPageChange={(page) => setParams(orderFilterSearch({ ...filters, page }))}
        onStatusChange={(status) => setParams(orderFilterSearch({ status }))}
        onGroupChange={(group) => setParams(orderFilterSearch({ group }))}
      />
    </OrdersLinkContext.Provider>
  );
}
