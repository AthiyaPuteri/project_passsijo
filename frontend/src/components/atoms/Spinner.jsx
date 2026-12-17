import { cx } from '../../utils/cx.js';
import { warnUnknownOption } from '../warn.js';

const SIZE_PX = { sm: 14, md: 20, lg: 32 };

/**
 * Loading indicator: an arc that turns three times and rests, beside words that stay for as long as the work goes on
 * (so a wait that outlives the arc is still explained). Stand-alone use announces `label` (role="status"). Inside a
 * control whose label already explains the state, pass `decorative`.
 *
 * @param {object} props
 * @param {'sm' | 'md' | 'lg'} [props.size='md']
 * @param {string} [props.label='Memuat…']
 * @param {boolean} [props.decorative=false] hide from assistive technology
 * @param {string} [props.className]
 */
export function Spinner({ size = 'md', label = 'Memuat…', decorative = false, className }) {
  let px = SIZE_PX[size];
  if (!px) {
    warnUnknownOption('Spinner', 'size', size, 'md');
    px = SIZE_PX.md;
  }
  const ring = (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="mo-spin shrink-0"
    >
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="44 16" />
    </svg>
  );

  if (decorative) {
    return <span className={cx('inline-flex', className)}>{ring}</span>;
  }
  return (
    <span role="status" className={cx('inline-flex items-center gap-2', className)}>
      {ring}
      <span className="text-label">{label}</span>
    </span>
  );
}
