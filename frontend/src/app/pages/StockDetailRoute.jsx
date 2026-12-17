import { lazy, Suspense } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { MarketLinkContext } from '../../features/market/marketLinks.js';
import { StockDetailPage } from '../../features/market/StockDetailPage.jsx';
import { useStockDetail } from '../../features/market/useStockDetail.js';
import { OrderDialogs } from '../../features/ticket/OrderDialogs.jsx';
import { useOrderTicket } from '../../features/ticket/useOrderTicket.js';
import { parseRouteId } from '../../utils/identifiers.js';
import { NotFoundPage } from './NotFoundPage.jsx';

const renderLink = (props) => <Link {...props} />;

// The development preview of the order REVIEW dialog (Batch 13c) with illustrative data, at /app/market/1?reviewPreview=buy|sell|queued|loading|refused|failed. It exists ONLY in a development server in mock mode: both
// conditions are build-time constants in a build (DEV is false, the mode is "real"), so the bundler removes the preview and its fixture; `inMockMode()` is read again at render. The customer's own review is OrderDialogs.jsx.
const inMockMode = () => import.meta.env.VITE_API_MODE === 'mock' || !import.meta.env.VITE_API_MODE;
const Preview = import.meta.env.DEV && (import.meta.env.VITE_API_MODE === 'mock' || !import.meta.env.VITE_API_MODE)
  ? { Component: lazy(() => import('../../features/ticket/OrderReviewPreview.jsx')), param: 'reviewPreview', variants: ['buy', 'sell', 'queued', 'loading', 'refused', 'failed'] }
  : null;

// The development preview of the order RESULT panel (Batch 14c), at ?resultPreview=accepted|accepted-sell|accepted-recovered|uncertain|uncertain-notfound|recovering|rejected|rejected-retry|auth|unavailable. Same rules as above: a development server in
// mock mode only, folded away in a build. Its buttons only close it: no order is sent and nothing is checked.
const ResultPreview = import.meta.env.DEV && (import.meta.env.VITE_API_MODE === 'mock' || !import.meta.env.VITE_API_MODE)
  ? { Component: lazy(() => import('../../features/ticket/SubmissionResultPreview.jsx')), param: 'resultPreview', variants: ['accepted', 'accepted-sell', 'accepted-recovered', 'uncertain', 'uncertain-notfound', 'recovering', 'rejected', 'rejected-retry', 'auth', 'unavailable'] }
  : null;

function Detail({ instrumentId }) {
  const [params, setParams] = useSearchParams();
  const variant = Preview !== null && inMockMode() ? params.get(Preview.param) : null;
  const showPreview = variant !== null && Preview.variants.includes(variant);
  const resultVariant = ResultPreview !== null && inMockMode() ? params.get(ResultPreview.param) : null;
  const showResult = resultVariant !== null && ResultPreview.variants.includes(resultVariant);
  const data = useStockDetail(instrumentId);
  const ticket = useOrderTicket({ instrumentId, detail: data });
  const navigate = useNavigate();
  return (
    <MarketLinkContext.Provider value={renderLink}>
      <StockDetailPage instrument={data.instrument} quote={data.quote} position={data.position} chart={data.chart} range={data.range} reference={data.reference} watched={data.watched} ticket={ticket} />
      <OrderDialogs ticket={ticket} symbol={data.instrument.status === 'ready' ? data.instrument.data.symbol : ''} onOpenOrder={(orderId) => navigate(`/app/orders/${orderId}`)} onOpenOrders={() => navigate('/app/orders')} />
      {showPreview ? <Suspense fallback={null}><Preview.Component variant={variant} onClose={() => setParams({})} /></Suspense> : null}
      {showResult ? <Suspense fallback={null}><ResultPreview.Component key={resultVariant} variant={resultVariant} onClose={() => setParams({})} /></Suspense> : null}
    </MarketLinkContext.Provider>
  );
}

/**
 * Route element of /app/market/:instrumentId (Batch 10b): Detail saham with its data. The id is validated before anything is read (a malformed, zero, negative or unsafe
 * id is the 404 page and no request is sent). The detail is keyed by the id, so going from one instrument to another starts clean. An order is sent only from the review dialog of the ticket (OrderDialogs.jsx).
 */
export function StockDetailRoute() {
  const { instrumentId } = useParams();
  const id = parseRouteId(instrumentId);
  if (id === null) return <NotFoundPage />;
  return <Detail key={id} instrumentId={id} />;
}
