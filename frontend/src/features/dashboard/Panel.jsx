import { cx } from '../../utils/cx.js';

const PILLARS = {
  invest: 'bg-pillar-invest',
  learn: 'bg-pillar-learn',
  connect: 'bg-pillar-connect',
};

/** White card of the Beranda (FigCraft: radius 24, 32px padding from 1024px; 20px on a phone). */
export function Panel({ labelledBy, className, busy = false, children }) {
  return (
    <section aria-labelledby={labelledBy} aria-busy={busy ? 'true' : undefined} className={cx('min-w-0 rounded-card bg-panel p-5 shadow-card sm:p-8', className)}>
      {children}
    </section>
  );
}

/** Pillar tag next to a card title: the word is always shown, the colour only supports it. */
export function PillarTag({ pillar, children }) {
  return <span className={cx('inline-flex items-center rounded-pill px-3 py-1 text-label text-ink', PILLARS[pillar] ?? PILLARS.invest)}>{children}</span>;
}

/** Title row of a card: heading (+ optional pillar tag) on the left, a link or control on the right. */
export function PanelHeader({ id, title, pillar, pillarLabel, action }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <h2 id={id} className="text-section text-ink">{title}</h2>
        {pillar ? <PillarTag pillar={pillar}>{pillarLabel}</PillarTag> : null}
      </div>
      {action}
    </div>
  );
}
