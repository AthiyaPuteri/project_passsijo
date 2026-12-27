import { cx } from '../../utils/cx.js';

/** White card of the Beranda (FigCraft: radius 24, 32px padding from 1024px; 20px on a phone). */
export function Panel({ labelledBy, className, busy = false, children }) {
  return (
    <section aria-labelledby={labelledBy} aria-busy={busy ? 'true' : undefined} className={cx('min-w-0 rounded-card bg-panel p-5 shadow-card sm:p-8', className)}>
      {children}
    </section>
  );
}

/** Title row of a card: heading on the left, a link or control on the right. */
export function PanelHeader({ id, title, action }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="min-w-0 text-section text-ink">{title}</h2>
      {action}
    </div>
  );
}
