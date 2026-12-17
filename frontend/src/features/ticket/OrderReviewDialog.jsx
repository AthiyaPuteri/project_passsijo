import { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/index.js';
import { ReviewSummary } from './ReviewSummary.jsx';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const HEADLINE = Object.freeze({
  invalid: 'Isian belum benar. Perbaiki di tiket sebelum meninjau.',
  incomplete: 'Isian belum lengkap. Lengkapi tiket sebelum meninjau.',
  unavailable: 'Data yang dibutuhkan belum tersedia, jadi order belum dapat ditinjau.',
  'contract-pending': 'Order belum dapat dikirim: ada aturan yang belum ditetapkan dalam kontrak API.',
  ready: 'Periksa sekali lagi sebelum dikirim.',
});

/**
 * The order review dialog (organism; FigCraft s18 "Tinjau order beli" and s36 "Tinjau order jual"), Batch 13c: a modal that shows what the ticket holds and WHAT STILL BLOCKS it. It is presentation only: it draws the
 * review model it is given (reviewModel.js), calls `onClose` and nothing else. The primary button ("Kirim order …") is disabled in every state: sending an order is Batch 14, and a review whose requirements are not
 * all verified could not be sent anyway. Nothing here fetches, computes, stores, reads a route or the session, or says an order was received.
 *
 * Dialog behaviour: `role="dialog"`, `aria-modal`, named by its heading and described by its first sentence; focus goes to the HEADING on opening (Batch 13d: it is not a tab stop, it keeps the title and the close button in view on a small screen and a screen reader starts at the title; Tab then reaches the close button), Tab and Shift+Tab stay inside, Escape and the two close
 * buttons call `onClose`, the rest of the page is made inert and its scrolling stopped while open, and focus goes back to the control that was focused before it opened when it closes. A click on the backdrop does not close it.
 *
 * @param {object} props
 * @param {object} props.review the review model
 * @param {() => void} props.onClose
 */
export function OrderReviewDialog({ review, onClose }) {
  const id = useId();
  const root = useRef(null);
  const heading = useRef(null);
  const title = review.word ? `Tinjau order ${review.word}` : 'Tinjau order';
  const blockers = review.blockers;

  useLayoutEffect(() => {
    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const inerted = [...document.body.children].filter((node) => node !== root.current && !node.hasAttribute('inert'));
    for (const node of inerted) node.setAttribute('inert', '');
    document.body.style.overflow = 'hidden';
    heading.current?.focus();
    return () => {
      for (const node of inerted) node.removeAttribute('inert');
      document.body.style.overflow = previousOverflow;
      if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
    };
  }, []);

  const handleKey = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = [...root.current.querySelectorAll(FOCUSABLE)];
    if (items.length === 0) return;
    const head = items[0];
    const tail = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === head || document.activeElement === heading.current)) {
      event.preventDefault();
      tail.focus();
    } else if (!event.shiftKey && document.activeElement === tail) {
      event.preventDefault();
      head.focus();
    } else if (!root.current.contains(document.activeElement)) {
      event.preventDefault();
      head.focus();
    }
  };

  return createPortal(
    <div ref={root} className="fixed inset-0 z-50 overflow-y-auto bg-ink/50 p-4" onKeyDown={handleKey}>
      <div className="pointer-events-none grid min-h-full place-items-center">
        <section role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} className="pointer-events-auto flex w-full max-w-col-minor min-w-0 flex-col gap-5 rounded-lg bg-panel p-5 shadow-overlay sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 ref={heading} id={`${id}-title`} tabIndex={-1} className="text-section text-ink outline-none">{title}</h2>
              <p id={`${id}-description`} className="mt-1 text-body text-ink-2">{HEADLINE[review.status] ?? HEADLINE.unavailable}</p>
            </div>
            <Button variant="secondary" aria-label="Tutup peninjauan order" onClick={onClose} className="!size-11 shrink-0 !px-0">×</Button>
          </div>

          <ReviewSummary review={review} />

          {blockers.length > 0 ? (
            <div role="status" className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">
              <p className="font-bold">Yang belum terpenuhi:</p>
              <ul className="mt-1 list-disc pl-5">
                {blockers.map((blocker) => <li key={blocker.check + blocker.message}>{blocker.message}</li>)}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={onClose}>Ubah order</Button>
            <Button disabled aria-describedby={`${id}-send-reason`}>{review.word ? `Kirim order ${review.word}` : 'Kirim order'}</Button>
          </div>
          <p id={`${id}-send-reason`} className="text-caption text-ink-2">Pengiriman order belum tersedia. Tidak ada order yang dikirim dari layar ini.</p>
        </section>
      </div>
    </div>,
    document.body,
  );
}
