import { useId, useState } from 'react';
import { AgreeCheck, Button, ModalFrame } from '../../components/index.js';
import { ReviewSummary } from './ReviewSummary.jsx';
import { sentences, useT } from '../../i18n/index.js';
import { TICKET_MESSAGES } from './messages.js';


const HEADLINES = Object.freeze(['loading', 'ready', 'refused', 'failed']);

/**
 * The order review dialog (organism; FigCraft s18 "Tinjau order beli" and s36 "Tinjau order jual"): the exact order that would be sent, what the server says it costs, and the one button that sends it. It is presentation
 * only: it draws the review model it is given (reviewModel.js) and calls its callbacks. "Kirim order" works only for a review the server gave an estimate for (`confirmable`) and
 * after the customer ticked the consent for exactly that total (another estimate asks again); a refusal says what to change, and a check
 * that failed can be repeated.
 *
 * @param {object} props
 * @param {object} props.review the review model
 * @param {() => void} props.onClose "Ubah order" and the close button
 * @param {() => void} [props.onSend]
 * @param {() => void} [props.onRetry] asks for the estimate again (after a check that failed)
 * @param {() => void} [props.onRefreshPrice] reads the last price again (an old one holds the order back, `review.needsPrice`)
 * @param {boolean} [props.isRefreshingPrice]
 * @param {boolean} [props.hasRefreshFailed]
 * @param {string | null} [props.problem] why pressing "Kirim order" sent nothing
 * @param {string} [props.returnFocusId]
 */
export function OrderReviewDialog({ review, onClose, onSend, onRetry, onRefreshPrice, isRefreshingPrice = false, hasRefreshFailed = false, problem = null, returnFocusId }) {
  const id = useId();
  const t = useT(TICKET_MESSAGES);
  const [agreedTotal, setAgreedTotal] = useState(null);
  const { total } = review.estimates;
  const isAgreed = review.confirmable && agreedTotal === total;
  const refreshPrice = () => {
    setAgreedTotal(null); // agreed while looking at the old price
    onRefreshPrice();
  };
  return (
    <ModalFrame labelledBy={`${id}-title`} describedBy={`${id}-description`} returnFocusId={returnFocusId} onClose={onClose}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`${id}-title`} tabIndex={-1} className="text-section text-ink outline-none">{t('review.title', { word: review.word })}</h2>
          <p id={`${id}-description`} role="status" className="mt-1 text-body text-ink-2">{HEADLINES.includes(review.status) ? t(`review.${review.status}`) : null}</p>
        </div>
        <Button variant="secondary" aria-label={t('review.close')} onClick={onClose} className="!size-11 shrink-0 !px-0">×</Button>
      </div>

      <ReviewSummary review={review} />

      {review.message ? <p role="alert" className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{review.message}</p> : null}
      {review.needsPrice ? <p role="alert" className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{t(hasRefreshFailed && !isRefreshingPrice ? 'review.oldFailed' : 'review.old')}</p> : null}
      {problem ? <p role="alert" className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{problem}</p> : null}

      {review.confirmable ? (
        <AgreeCheck label={t(`review.agree.${review.side === 'BUY' ? 'BUY' : 'SELL'}`, { symbol: review.instrument.symbol, lots: review.lots })} checked={isAgreed} onChange={(checked) => setAgreedTotal(checked ? total : null)} />
      ) : null}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>{t('review.change')}</Button>
        {review.status === 'failed'
          ? <Button onClick={onRetry}>{t('review.again')}</Button>
          : review.needsPrice
            ? <Button onClick={refreshPrice} loading={isRefreshingPrice} loadingLabel={t('review.refreshing')}>{t('review.refresh')}</Button>
            : <Button disabled={!isAgreed} aria-describedby={`${id}-send-note`} onClick={onSend}>{t('review.send', { word: review.word })}</Button>}
      </div>
      <p id={`${id}-send-note`} className="text-caption text-ink-2">{sentences(review.confirmable && !isAgreed && t('review.agreeFirst'), t('review.note'))}</p>
    </ModalFrame>
  );
}
