import { cx } from '../../utils/cx.js';

/** White card of the Research screens (FigCraft s25/s26: radius 24, flat on the page background, 32px padding from 640px, 20px on a phone). */
export function ResearchPanel({ labelledBy, className, children }) {
  return (
    <section aria-labelledby={labelledBy} className={cx('min-w-0 rounded-card bg-panel p-5 sm:p-8', className)}>
      {children}
    </section>
  );
}
