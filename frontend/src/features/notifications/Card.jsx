import { cx } from '../../utils/cx.js';

/** White card of the notification screens (FigCraft: radius 24, flat on the page background, 32px padding from 640px, 20px on a phone). */
export function Card({ labelledBy, label, className, children }) {
  return (
    <section aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : label} className={cx('min-w-0 rounded-card bg-panel p-5 sm:p-8', className)}>
      {children}
    </section>
  );
}
