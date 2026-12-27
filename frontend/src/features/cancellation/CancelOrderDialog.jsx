import { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackStep } from '../../hooks/leaveGuard.js';
import { Button, DetailRow, StatusBadge } from '../../components/index.js';
import { formatOrderNumber, formatQuantity } from '../orders/orderFormat.js';
import { describeOrderStatus } from '../orders/orderStatus.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { CANCEL_MESSAGES } from './messages.js';


const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The confirmation of a cancellation (organism; FigCraft s39 "Batalkan sisa order?"), Batch 15b. It is presentation only: it draws the draft it is given (cancelController `open()` made it from the order the user sees) and calls `onConfirm` and `onBack`.
 * It has no request, no store, no router, no session, no clock, no key and no arithmetic on money. It is NOT shown anywhere in the customer application (the cancel button of the order page stays disabled): it exists for tests and for the development preview.
 *
 * What it says, and what it leaves out on purpose:
 *  - the order (number, side, symbol), its status, what is ALREADY FILLED (and that it stays valid) and the part that would be cancelled, in the lots or shares the order is in. All of it is what the order, as the user sees it, says;
 *  - that a cancellation can not be undone, and that if the order changes before the cancellation is processed the server refuses it and the user is asked to look again (the version the user saw is what the request is bound to: `expectedVersion`);
 *  - it does NOT say how much money is released, when anything settles, or that fees change (FigCraft s39 shows "Dana yang dilepas": the contract has no such figure, finding CAN-05, so none is shown).
 *
 * Dialog behaviour (the same as OrderReviewDialog, Batch 13c/13d): `role="dialog"`, `aria-modal`, named by its heading and described by its first sentence; focus goes to the HEADING when it opens; Tab stays inside; Escape and "Tetap aktif" call `onBack`; the page behind
 * is inert and does not scroll; focus goes back to the control that opened it. A click on the backdrop does not close it. While the cancellation is being sent (`busy`) the confirm button is `aria-disabled` and `aria-busy` (not `disabled`: keyboard focus stays),
 * its click does nothing, and Escape does nothing: the dialog can not be walked away from in the middle of a request.
 *
 * @param {object} props
 * @param {{ order: object, request: object, assessment: { remaining: number } }} props.draft the draft of the controller
 * @param {number | null} [props.lotSize] shares per lot, when known (otherwise shares are shown)
 * @param {boolean} [props.busy] the cancellation is being sent
 * @param {boolean} [props.entrance=true] the backdrop and the dialog come in together, once (motion guide L05); false when it replaces the result panel that was open. Closing is immediate
 * @param {() => void} props.onConfirm
 * @param {() => void} props.onBack
 */
export function CancelOrderDialog({ draft, lotSize = null, busy = false, onConfirm, onBack, entrance = true }) {
  useBackStep(busy ? () => {} : onBack);
  const t = useT(CANCEL_MESSAGES);
  const language = useLanguage();
  const id = useId();
  const root = useRef(null);
  const heading = useRef(null);
  const { order } = draft;
  const status = describeOrderStatus(order.status, language);
  const remaining = formatQuantity(draft.assessment.remaining, lotSize, language);
  const filled = order.filledQuantity;
  const number = formatOrderNumber(order.orderId);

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
      if (!busy) onBack();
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

  // A press on the backdrop must not pull focus out of the dialog (the page behind is inert, and Tab/Escape are handled on the dialog): the press is cancelled before it moves focus. It closes nothing.
  const keepFocus = (event) => {
    if (!event.target.closest('section')) event.preventDefault();
  };

  return createPortal(
    <div ref={root} className={`${entrance ? 'mo-backdrop ' : ''}fixed inset-0 z-50 overflow-y-auto bg-scrim/50 p-4`} onKeyDown={handleKey} onMouseDown={keepFocus}>
      <div className="pointer-events-none grid min-h-full place-items-center">
        <section role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} className={`${entrance ? 'mo-sheet ' : ''}pointer-events-auto flex w-full max-w-col-minor min-w-0 flex-col gap-5 rounded-lg bg-panel p-5 shadow-overlay sm:p-8`}>
          <div className="min-w-0">
            <h2 ref={heading} id={`${id}-title`} tabIndex={-1} className="text-section text-ink outline-none">{t('dialog.title')}</h2>
            <p id={`${id}-description`} className="mt-1 text-body text-ink-2">{t('dialog.description', { number, side: order.side === 'BUY' || order.side === 'SELL' ? t(`side.${order.side}`) : order.side, symbol: order.symbol })}</p>
          </div>

          <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body">
            <DetailRow label={t('status')}><StatusBadge tone={status.tone} className="text-label">{status.label}</StatusBadge></DetailRow>
            <DetailRow label={t('dialog.filled')}>{filled === null ? t('dialog.notAvailable') : filled > 0 ? t('dialog.filledStays', { quantity: formatQuantity(filled, lotSize, language) }) : t('dialog.noneFilled')}</DetailRow>
            <DetailRow label={t('dialog.remaining')}>{remaining}</DetailRow>
          </dl>

          <p id={`${id}-warning`} className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">
            {t('dialog.warning')}
          </p>

          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={busy ? undefined : onBack} aria-disabled={busy ? 'true' : undefined}>{t('dialog.keep')}</Button>
            {busy ? (
              <Button aria-disabled="true" aria-busy="true" aria-describedby={`${id}-warning`} className="!bg-action-disabled !text-ink-2 cursor-progress hover:!bg-action-disabled">{t('cancelling')}</Button>
            ) : (
              <Button onClick={onConfirm} aria-describedby={`${id}-warning`}>{t('dialog.confirm', { quantity: remaining })}</Button>
            )}
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}
