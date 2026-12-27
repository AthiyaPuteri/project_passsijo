import { useId, useState } from 'react';
import { ModalFrame } from '../../components/index.js';
import { OrderReviewDialog } from './OrderReviewDialog.jsx';
import { SubmissionResultPanel } from './SubmissionResultPanel.jsx';

/** The id of the ticket's heading (OrderTicket.jsx): where focus goes when the button that opened a dialog can no longer take it. */
const TICKET_HEADING = 'order-panel-title';

/** The dialog with what became of an order: the result panel inside the dialog frame. */
function OrderResultDialog({ result, symbol, entrance, onOpenOrder, onOpenOrders }) {
  const titleId = useId();
  return (
    <ModalFrame labelledBy={titleId} returnFocusId={TICKET_HEADING} entrance={entrance} onClose={result.onClose}>
      <SubmissionResultPanel
        titleId={titleId}
        submission={result.state}
        canRetry={result.canRetry}
        label={result.state.attempt?.label ?? ''}
        backTo={symbol}
        onRecover={result.onRecover}
        onRetry={result.onRetry}
        onAbandon={result.canAbandon ? result.onAbandon : undefined}
        onClose={result.onClose}
        onOpenOrder={(orderId) => { result.onClose(); onOpenOrder(orderId); }}
        onOpenOrders={onOpenOrders}
      />
    </ModalFrame>
  );
}

/**
 * The dialogs of the order ticket (organism): the review before sending and the result after it, never both. Opening one brings its sheet in once; the result that follows a review takes its place without a second entrance. It draws what useOrderTicket gives it; where "Lihat detail order" and "Buka Daftar order" go is the route's.
 *
 * @param {{ ticket: object, symbol: string, onOpenOrder: (orderId: number) => void, onOpenOrders: () => void }} props
 */
export function OrderDialogs({ ticket, symbol, onOpenOrder, onOpenOrders }) {
  const { review, result } = ticket;
  const now = result.open ? 'result' : review.open ? 'review' : null;
  const [shown, setShown] = useState({ now: null, before: null });
  if (shown.now !== now) setShown({ now, before: shown.now });
  if (result.open) return <OrderResultDialog result={result} entrance={shown.before !== 'review'} symbol={symbol} onOpenOrder={onOpenOrder} onOpenOrders={onOpenOrders} />;
  if (review.open) return <OrderReviewDialog review={review.model} onClose={review.onClose} onSend={review.onSend} onRetry={review.onRetry} onRefreshPrice={review.onRefreshPrice} isRefreshingPrice={review.isRefreshingPrice} hasRefreshFailed={review.hasRefreshFailed} problem={review.problem} returnFocusId={TICKET_HEADING} />;
  return null;
}
