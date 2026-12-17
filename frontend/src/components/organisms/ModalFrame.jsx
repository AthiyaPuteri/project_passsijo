import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../../utils/cx.js';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The frame of every dialog: a modal named by the heading its content draws. It owns the dialog behaviour and nothing else; it knows nothing of what it shows (an order, a report, a block).
 *
 * `role="dialog"`, `aria-modal`; focus goes to the HEADING on opening (an `h2` with `tabIndex={-1}`: it keeps the title in view on a small screen and a screen reader starts there), and back to it when the focused control
 * disappears with a change of content; Tab and Shift+Tab stay inside; Escape calls `onClose`; the rest of the page is inert and does not scroll while open. When it closes, focus returns to the control that was focused
 * before, or to `returnFocusId` when that control can no longer take it. A click on the backdrop does not close it.
 *
 * @param {object} props
 * @param {string} props.labelledBy id of the heading
 * @param {string} [props.describedBy]
 * @param {boolean} [props.entrance=true] the backdrop and the sheet come in together, once, on opening; false when the dialog replaces another one that was already open. Closing is always immediate
 * @param {string} [props.returnFocusId] id of an element that can always take focus (tabIndex -1)
 * @param {() => void} props.onClose
 * @param {React.ReactNode} props.children
 */
export function ModalFrame({ labelledBy, describedBy, returnFocusId, entrance = true, onClose, children }) {
  const root = useRef(null);
  const focusHeading = () => root.current?.querySelector('h2')?.focus();

  useLayoutEffect(() => {
    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const inerted = [...document.body.children].filter((node) => node !== root.current && !node.hasAttribute('inert'));
    for (const node of inerted) node.setAttribute('inert', '');
    document.body.style.overflow = 'hidden';
    focusHeading();
    return () => {
      for (const node of inerted) node.removeAttribute('inert');
      document.body.style.overflow = previousOverflow;
      const canTake = opener && opener.isConnected && opener !== document.body && !opener.disabled && typeof opener.focus === 'function';
      if (canTake) opener.focus();
      else if (returnFocusId) document.getElementById(returnFocusId)?.focus();
    };
  }, [returnFocusId]);

  useLayoutEffect(() => {
    if (!root.current.contains(document.activeElement)) focusHeading(); // the focused button went away with the content it belonged to
  });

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
    const onHeading = document.activeElement === root.current.querySelector('h2');
    if (event.shiftKey && (document.activeElement === head || onHeading)) {
      event.preventDefault();
      tail.focus();
    } else if (!event.shiftKey && document.activeElement === tail) {
      event.preventDefault();
      head.focus();
    }
  };

  return createPortal(
    <div ref={root} className={cx(entrance && 'mo-backdrop', 'fixed inset-0 z-50 overflow-y-auto bg-ink/50 p-4')} onKeyDown={handleKey}>
      <div className="pointer-events-none grid min-h-full place-items-center">
        <section role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-describedby={describedBy} className={cx(entrance && 'mo-sheet', 'pointer-events-auto flex w-full max-w-col-minor min-w-0 flex-col gap-5 rounded-lg bg-panel p-5 shadow-overlay sm:p-8')}>
          {children}
        </section>
      </div>
    </div>,
    document.body,
  );
}
