import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackStep } from '../../hooks/leaveGuard.js';
import { growFromPress } from '../../hooks/pressPoint.js';
import { cx } from '../../utils/cx.js';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
let openFrames = 0; // the page scrolls again when the last one closed, in whatever order they go

/**
 * The frame of every dialog: a modal named by the heading its content draws. It owns the dialog behaviour and nothing else; it knows nothing of what it shows (an order, a report, a block).
 *
 * `role="dialog"`, `aria-modal`; focus goes to the HEADING on opening (an `h2` with `tabIndex={-1}`: it keeps the title in view on a small screen and a screen reader starts there), and back to it when the focused control
 * disappears with a change of content; Tab and Shift+Tab stay inside; Escape calls `onClose`; the rest of the page is inert and does not scroll while open. When it closes, focus returns to the control that was focused
 * before, or to `returnFocusId` when that control can no longer take it. A click on the backdrop does not close it. The browser's back button does what Escape does.
 *
 * @param {object} props
 * @param {string} props.labelledBy id of the heading
 * @param {string} [props.describedBy]
 * @param {boolean} [props.entrance=true] the backdrop and the sheet come in together, once, on opening, and the sheet grows out of the control that was pressed; false when the dialog replaces another one that was already open. Closing is always immediate
 * @param {string} [props.returnFocusId] id of an element that can always take focus (tabIndex -1)
 * @param {'dialog' | 'sheet'} [props.shape='dialog'] 'sheet': a tall panel for a whole post and its replies (the whole screen on a phone, a centred panel above it, the page behind blurred); its content lays out its own head, scrolling middle and foot
 * @param {boolean} [props.inAddress=false] it is open because the address says so: the back button then takes it out of the address, which closes it
 * @param {() => void} props.onClose
 * @param {React.ReactNode} props.children
 */
export function ModalFrame({ labelledBy, describedBy, returnFocusId, entrance = true, shape = 'dialog', inAddress = false, onClose, children }) {
  useBackStep(inAddress ? null : onClose);
  const sheet = shape === 'sheet';
  const root = useRef(null);
  const focusHeading = () => root.current?.querySelector('h2')?.focus();

  useLayoutEffect(() => {
    const opener = document.activeElement;
    const inerted = [...document.body.children].filter((node) => node !== root.current && !node.hasAttribute('inert'));
    for (const node of inerted) node.setAttribute('inert', '');
    openFrames += 1;
    document.body.style.overflow = 'hidden';
    focusHeading();
    return () => {
      for (const node of inerted) node.removeAttribute('inert');
      openFrames -= 1;
      if (openFrames === 0) document.body.style.overflow = '';
      const canTake = opener && opener.isConnected && opener !== document.body && !opener.disabled && typeof opener.focus === 'function';
      if (canTake) opener.focus();
      else if (returnFocusId) document.getElementById(returnFocusId)?.focus();
    };
  }, [returnFocusId]);

  useLayoutEffect(() => {
    if (root.current.hasAttribute('inert')) return; // another dialog is open above this one and holds the focus
    if (!root.current.contains(document.activeElement)) focusHeading(); // the focused button went away with the content it belonged to
  });

  const handleKey = (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') event.stopPropagation(); // a dialog opened from another one: the key is this one's alone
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
    <div ref={root} className={cx(entrance && 'mo-backdrop', 'fixed inset-0 z-50 overflow-y-auto bg-scrim/50', sheet ? 'backdrop-blur-sm sm:p-4' : 'p-4')} onKeyDown={handleKey}>
      <div className="pointer-events-none grid min-h-full place-items-center">
        <section ref={growFromPress} role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-describedby={describedBy} className={cx(entrance && 'mo-sheet', 'pointer-events-auto flex w-full min-w-0 flex-col bg-panel shadow-overlay', sheet ? 'h-dvh max-w-[42rem] overflow-hidden sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-lg' : 'max-w-col-minor gap-5 rounded-lg p-5 sm:p-8')}>
          {children}
        </section>
      </div>
    </div>,
    document.body,
  );
}
