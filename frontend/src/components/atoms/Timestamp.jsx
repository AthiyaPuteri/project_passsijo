import { formatBusinessDate, formatInstant, formatTime } from '../../utils/dates.js';

const FORMATTERS = {
  datetime: (value, withSeconds) => formatInstant(value, { withSeconds }), // 10 Des 2026, 14.06 WIB
  time: (value, withSeconds) => formatTime(value, { withSeconds }), // 14.06 WIB
  date: (value) => formatBusinessDate(value), // 1 Des 2026 (no time-zone shift)
};

/**
 * Displays a time value. The source value is never changed; it is also written to `dateTime`.
 * - kind "datetime" / "time": UTC instant ending in Z, shown in Asia/Jakarta ("14.06 WIB").
 * - kind "date": business date "YYYY-MM-DD", shown as text only.
 * - `null`/`undefined` shows `placeholder`; an invalid value shows "Waktu tidak valid".
 *
 * @param {object} props
 * @param {string | null | undefined} props.value
 * @param {'datetime' | 'time' | 'date'} [props.kind='datetime']
 * @param {boolean} [props.withSeconds=false]
 * @param {string} [props.placeholder='Belum tersedia']
 * @param {string} [props.className]
 */
export function Timestamp({
  value,
  kind = 'datetime',
  withSeconds = false,
  placeholder = 'Belum tersedia',
  className,
}) {
  if (value === null || value === undefined) {
    return <span className={className}>{placeholder}</span>;
  }

  let text;
  try {
    const format = FORMATTERS[kind];
    if (!format) throw new Error('INVALID_KIND');
    text = format(value, withSeconds);
  } catch {
    if (import.meta.env.DEV) console.error('Timestamp: invalid value or kind');
    return <span className={className}>Waktu tidak valid</span>;
  }

  return (
    <time dateTime={value} className={className}>
      {text}
    </time>
  );
}
