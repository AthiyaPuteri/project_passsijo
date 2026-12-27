import { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackStep } from '../../hooks/leaveGuard.js';
import { Button, DetailRow, Timestamp } from '../../components/index.js';
import { useT } from '../../i18n/index.js';
import { NEW_RUN_MESSAGES } from './messages.js';


const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The confirmation of "Mulai run baru" (organism; FigCraft s42 "Mulai run baru?"), Batch 15c. It is presentation only: it draws the draft it is given (newRunController `open()` made it from the run the user sees) and calls `onConfirm` and `onBack`. It has no request,
 * no store, no router, no session, no clock, no key and no arithmetic. It is NOT shown anywhere in the customer application (the "Mulai run baru" button of the portfolio stays disabled): it exists for tests and for the development preview.
 *
 * What it says, and what it leaves out on purpose:
 *  - which run is replaced (the one on screen) and since when, that the old run is CLOSED (archived) and a new run is opened, that the old run's history stays, and that this can not be undone from the app;
 *  - the server's own list of reasons for refusing (open orders, reservations, unsettled trades, pending transfers): it is the OpenAPI sentence, and it is said as "the server refuses", not as something the screen has checked (there is no endpoint that checks beforehand);
 *  - it does NOT say how much cash the new run starts with (it is known only from the server's answer, after the run exists), how many orders or positions are affected, what is released, or that any fee applies, and it never uses the words for deleting or for "resetting everything":
 *    nothing is deleted. FigCraft s42 shows "Modal awal run baru Rp10.000.000,00"; the contract has no such figure before the run exists (RUN-03), so none is shown.
 *
 * Dialog behaviour (the same as OrderReviewDialog and CancelOrderDialog): `role="dialog"`, `aria-modal`, named by its heading and described by its first sentence; focus goes to the HEADING when it opens; Tab stays inside; Escape and "Batal" call `onBack`; the page behind is
 * inert and does not scroll; focus goes back to the control that opened it. A click on the backdrop does not close it and does not take focus out. While the request is being sent (`busy`) the confirm button is `aria-disabled` and `aria-busy` (not `disabled`: keyboard
 * focus stays), its click does nothing, and Escape and "Batal" do nothing: the dialog can not be walked away from in the middle of a request. (The modal behaviour is a third copy of the same code: finding RUN-12.)
 *
 * @param {object} props
 * @param {{ run: { paperRunId: number, startedAt: string | null } }} props.draft the draft of the controller
 * @param {(paperRunId: number) => string} [props.nameOf] the run's name ("Run 2", the account's own number); without it a run is just "Run", never its id
 * @param {boolean} [props.busy] the request is being sent
 * @param {boolean} [props.entrance=true] the backdrop and the dialog come in together, once (motion guide L05); false when it replaces the result panel that was open. Closing is immediate
 * @param {() => void} props.onConfirm
 * @param {() => void} props.onBack
 */
export function NewRunDialog({ draft, nameOf = () => 'Run', busy = false, onConfirm, onBack, entrance = true }) {
  useBackStep(busy ? () => {} : onBack);
  const t = useT(NEW_RUN_MESSAGES);
  const id = useId();
  const root = useRef(null);
  const heading = useRef(null);
  const { run } = draft;
  const name = nameOf(run.paperRunId);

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
            <p id={`${id}-description`} className="mt-1 text-body text-ink-2">{t('dialog.description', { run: name })}</p>
          </div>

          <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body">
            <DetailRow label={t('dialog.closed')}>{name}{run.startedAt ? <>{t('dialog.since')} <Timestamp value={run.startedAt} kind="datetime" /></> : null}</DetailRow>
            <DetailRow label={t('dialog.history')}>{t('dialog.kept')}</DetailRow>
            <DetailRow label={t('dialog.capital')}>{t('dialog.byServer')}</DetailRow>
          </dl>

          <p className="text-label text-ink-2">
            {t('dialog.note')}
          </p>

          <p id={`${id}-warning`} className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">
            {t('dialog.warning')}
          </p>

          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={busy ? undefined : onBack} aria-disabled={busy ? 'true' : undefined}>{t('dialog.cancel')}</Button>
            {busy ? (
              <Button aria-disabled="true" aria-busy="true" aria-describedby={`${id}-warning`} className="!bg-action-disabled !text-ink-2 cursor-progress hover:!bg-action-disabled">{t('starting')}</Button>
            ) : (
              <Button onClick={onConfirm} aria-describedby={`${id}-warning`}>{t('dialog.confirm')}</Button>
            )}
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}
