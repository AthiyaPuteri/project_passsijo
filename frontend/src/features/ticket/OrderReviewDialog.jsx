import { useId } from 'react';
import { Button } from '../../components/index.js';
import { ModalFrame } from './ModalFrame.jsx';
import { ReviewSummary } from './ReviewSummary.jsx';

const HEADLINE = Object.freeze({
  loading: 'Server sedang memeriksa order dan menghitung biayanya…',
  ready: 'Periksa sekali lagi sebelum dikirim.',
  refused: 'Order ini belum dapat dikirim.',
  failed: 'Order belum dapat diperiksa.',
});

/**
 * The order review dialog (organism; FigCraft s18 "Tinjau order beli" and s36 "Tinjau order jual"): the exact order that would be sent, what the server says it costs, and the one button that sends it. It is presentation
 * only: it draws the review model it is given (reviewModel.js) and calls its callbacks. "Kirim order" works only for a review the server gave an estimate for (`confirmable`); a refusal says what to change, and a check
 * that failed can be repeated.
 *
 * @param {object} props
 * @param {object} props.review the review model
 * @param {() => void} props.onClose "Ubah order" and the close button
 * @param {() => void} [props.onSend]
 * @param {() => void} [props.onRetry] asks for the estimate again (after a check that failed)
 * @param {string | null} [props.problem] why pressing "Kirim order" sent nothing
 * @param {string} [props.returnFocusId]
 */
export function OrderReviewDialog({ review, onClose, onSend, onRetry, problem = null, returnFocusId }) {
  const id = useId();
  return (
    <ModalFrame labelledBy={`${id}-title`} describedBy={`${id}-description`} returnFocusId={returnFocusId} onClose={onClose}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`${id}-title`} tabIndex={-1} className="text-section text-ink outline-none">Tinjau order {review.word}</h2>
          <p id={`${id}-description`} role="status" className="mt-1 text-body text-ink-2">{HEADLINE[review.status]}</p>
        </div>
        <Button variant="secondary" aria-label="Tutup peninjauan order" onClick={onClose} className="!size-11 shrink-0 !px-0">×</Button>
      </div>

      <ReviewSummary review={review} />

      {review.message ? <p role="alert" className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{review.message}</p> : null}
      {problem ? <p role="alert" className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{problem}</p> : null}

      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>Ubah order</Button>
        {review.status === 'failed'
          ? <Button onClick={onRetry}>Periksa lagi</Button>
          : <Button disabled={!review.confirmable} aria-describedby={`${id}-send-note`} onClick={onSend}>Kirim order {review.word}</Button>}
      </div>
      <p id={`${id}-send-note`} className="text-caption text-ink-2">Uang virtual. Angka di atas dihitung server sekarang; server memeriksa lagi saat order dikirim.</p>
    </ModalFrame>
  );
}
