import { useState } from 'react';
import { cx } from '../../utils/cx.js';

/**
 * A small decorative mark that fades once when `value` changes (motion guide A05, M03, M05, P05). The value itself is drawn by the caller, at once and in its final form: this says nothing a
 * screen reader or a person without motion would miss (it is invisible then).
 *
 * The first value, a repeated value and a missing value draw no mark. While `paused` (stale data) nothing is compared, so the next fresh value is compared with the last fresh one.
 * The comparison belongs to ONE thing: give the mark a `key` with its identity (the symbol, the order id), so another instrument or order is never shown as a change.
 *
 * @param {object} props
 * @param {string | number | null | undefined} props.value
 * @param {boolean} [props.paused=false]
 * @param {string} [props.className] size, colour and place (the mark takes no room in the layout: position it absolutely)
 */
export function ChangeMark({ value, paused = false, className }) {
  const [seen, setSeen] = useState({ value: null, changes: 0 });
  if (!paused && value !== null && value !== undefined && value !== seen.value) {
    setSeen({ value, changes: seen.value === null ? 0 : seen.changes + 1 });
  }
  if (seen.changes === 0) return null;
  return <span key={seen.changes} aria-hidden="true" data-change-mark="" className={cx('mo-accent absolute w-1 rounded-pill bg-primary', className)} />;
}
