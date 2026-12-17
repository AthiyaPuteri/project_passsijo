import { cx } from '../../utils/cx.js';
import { warnUnknownOption } from '../warn.js';

// 24px for one line (16px line + 4px top and bottom); grows instead of overflowing when the label wraps.
const BASE = 'inline-flex min-h-6 max-w-full items-center rounded-badge px-2 py-1 text-caption';

const TONES = {
  simulasi: 'bg-sim font-bold text-ink',
  usulan: 'border border-dashed border-proposal bg-proposal-soft text-proposal',
  naik: 'bg-gain-soft text-gain',
  turun: 'bg-loss-soft text-loss',
  menunggu: 'bg-warning-soft text-warning',
  aktif: 'bg-primary-soft text-primary-ink',
  netral: 'bg-disabled text-ink-2',
};

/**
 * Compact status label. The text is mandatory: status is never conveyed by colour alone.
 * An unknown tone falls back to "netral" (and warns in development).
 *
 * @param {object} props
 * @param {'simulasi' | 'usulan' | 'naik' | 'turun' | 'menunggu' | 'aktif' | 'netral'} props.tone
 * @param {React.ReactNode} props.children visible text
 * @param {string} [props.className]
 */
export function StatusBadge({ tone, children, className }) {
  let toneClass = TONES[tone];
  if (!toneClass) {
    warnUnknownOption('StatusBadge', 'tone', tone, 'netral');
    toneClass = TONES.netral;
  }
  return <span className={cx(BASE, toneClass, className)}>{children}</span>;
}
