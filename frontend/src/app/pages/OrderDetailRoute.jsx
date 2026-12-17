import { Link, useParams } from 'react-router';
import { OrderDetailScreen } from '../../features/orders/OrderDetailScreen.jsx';
import { OrdersLinkContext } from '../../features/orders/ordersLinks.js';
import { useOrderDetail } from '../../features/orders/useOrderDetail.js';
import { parseRouteId } from '../../utils/identifiers.js';
import { NotFoundPage } from './NotFoundPage.jsx';

const renderLink = (props) => <Link {...props} />;

function Detail({ orderId }) {
  const section = useOrderDetail(orderId);
  return (
    <OrdersLinkContext.Provider value={renderLink}>
      <OrderDetailScreen section={section} />
    </OrdersLinkContext.Provider>
  );
}

/**
 * Route element of /app/orders/:orderId (Batch 11b): the order detail with its data. The id is validated before anything is read (a malformed, zero, negative or unsafe id is the 404 page and no
 * request is sent). The detail is keyed by the id, so going from one order to another starts clean. It never sends or cancels an order.
 */
export function OrderDetailRoute() {
  const { orderId } = useParams();
  const id = parseRouteId(orderId);
  if (id === null) return <NotFoundPage />;
  return <Detail key={id} orderId={id} />;
}
