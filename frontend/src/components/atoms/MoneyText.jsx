import { cx } from '../../utils/cx.js';
import { formatIDR, moneyDirection } from '../../utils/money.js';
import { warnUnknownOption } from '../warn.js';
import { DIRECTION_TONE_CLASS } from './direction.js';

const SIZES = {
  // text-display-sm (28/36) on narrow screens so "Rp10.492.500,00" fits 375px; Display/Amount 37/48 from 768px (FigCraft).
  display: 'text-display-sm font-bold md:text-display',
  secondary: 'text-section font-bold',
  body: 'text-body',
  label: 'text-label', // 13/18, e.g. the change line in QuoteSummary (FigCraft Label)
};

const TONES = {
  default: 'text-ink',
  gain: 'text-gain',
  loss: 'text-loss',
};

const DIRECTION_WORDS = { up: 'naik', down: 'turun', flat: 'tetap' };

const MINUS = '\u2212'; // U+2212, as in the prototype ("−1,20%")

function TrendMark({ direction }) {
  const color = DIRECTION_TONE_CLASS[direction];
  if (direction === 'flat') {
    return (
      <span aria-hidden="true" className={cx('self-center', color)}>
        —
      </span>
    );
  }
  const points = direction === 'up' ? '0,8 5,0 10,8' : '0,0 10,0 5,8';
  return (
    <svg width="10" height="8" viewBox="0 0 10 8" aria-hidden="true" className={cx('self-center', color)}>
      <polygon points={points} fill="currentColor" />
    </svg>
  );
}

/**
 * Displays money from a canonical string ("10492500.00") as "Rp10.492.500,00".
 * - `null`/`undefined` is never shown as zero: it shows `placeholder`.
 * - A value that is not canonical money shows "Data tidak valid" (the component never throws).
 * - Negative values use U+2212. The source value is never modified.
 *
 * @param {object} props
 * @param {string | null | undefined} props.value canonical money string or null
 * @param {'display' | 'secondary' | 'body' | 'label'} [props.size='body']
 * @param {'default' | 'gain' | 'loss' | 'auto'} [props.tone='default'] "auto" colours by sign and adds the trend mark
 * @param {boolean} [props.signed=false] show "+" before positive values
 * @param {boolean} [props.trend=false] show ▲ ▼ or — before the amount (always on when tone="auto")
 * @param {boolean} [props.symbol=true] false → "5.500,00" (instrument prices have no "Rp")
 * @param {string} [props.placeholder='Belum tersedia']
 * @param {string} [props.className]
 */
export function MoneyText({
  value,
  size = 'body',
  tone = 'default',
  signed = false,
  trend = false,
  symbol = true,
  placeholder = 'Belum tersedia',
  className,
}) {
  let sizeClass = SIZES[size];
  if (!sizeClass) {
    warnUnknownOption('MoneyText', 'size', size, 'body');
    sizeClass = SIZES.body;
  }
  if (tone !== 'auto' && !Object.hasOwn(TONES, tone)) {
    warnUnknownOption('MoneyText', 'tone', tone, 'default');
  }

  if (value === null || value === undefined) {
    return <span className={cx(sizeClass, 'text-ink-2', className)}>{placeholder}</span>;
  }

  let text;
  let direction;
  try {
    text = formatIDR(value, { symbol, signed });
    direction = moneyDirection(value);
  } catch {
    if (import.meta.env.DEV) console.error('MoneyText: value is not canonical money');
    return <span className={cx(sizeClass, 'text-ink-2', className)}>Data tidak valid</span>;
  }

  const display = text.startsWith('-') ? `${MINUS}${text.slice(1)}` : text;
  const showTrend = trend || tone === 'auto';
  const toneClass = tone === 'auto' ? DIRECTION_TONE_CLASS[direction] : (TONES[tone] ?? TONES.default);

  return (
    <span className={cx('inline-flex items-baseline gap-1 whitespace-nowrap', sizeClass, toneClass, className)}>
      {showTrend ? <TrendMark direction={direction} /> : null}
      {showTrend ? <span className="sr-only">{DIRECTION_WORDS[direction]} </span> : null}
      <span>{display}</span>
    </span>
  );
}
