import { useParams } from 'react-router';
import { parseRouteId } from '../../utils/identifiers.js';
import { NotFoundPage } from './NotFoundPage.jsx';
import { PlaceholderPage } from './PlaceholderPage.jsx';

/**
 * Placeholder of a page that is about one resource (/app/orders/:orderId, ...). The route ID is validated BEFORE
 * anything would be fetched (FE guide §6): a malformed, zero, negative, fractional or unsafe ID is a 404.
 *
 * @param {{ param: string, title: string }} props `param` is the route parameter name, e.g. "orderId"
 */
export function ResourcePlaceholderPage({ param, title }) {
  const params = useParams();
  if (parseRouteId(params[param]) === null) return <NotFoundPage />;
  return <PlaceholderPage title={title} />;
}
