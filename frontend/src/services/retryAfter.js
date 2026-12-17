/**
 * Reader for the HTTP `Retry-After` header (RFC 9110 §10.2.3).
 * The backend sends whole seconds (2 for DATABASE_BUSY, 10 for SERVICE_UNAVAILABLE) on 503 and
 * a retry hint on 429, but a proxy may send an HTTP date, so both forms are understood.
 *
 * This only reads the value. It never retries anything.
 */

const MAX_RETRY_AFTER_SECONDS = 366 * 24 * 60 * 60; // longer than a year is treated as invalid

const DAYS = 'Mon|Tue|Wed|Thu|Fri|Sat|Sun';
const LONG_DAYS = 'Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday';
const MONTHS = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';

// "Sun, 06 Nov 1994 08:49:37 GMT" (preferred form) and the obsolete "Sunday, 06-Nov-94 08:49:37 GMT".
// The third obsolete form (asctime) has no time zone, so it cannot be read safely and is rejected.
const IMF_FIXDATE = new RegExp(`^(${DAYS}), \\d{2} (${MONTHS}) \\d{4} \\d{2}:\\d{2}:\\d{2} GMT$`);
const RFC850_DATE = new RegExp(`^(${LONG_DAYS}), \\d{2}-(${MONTHS})-\\d{2} \\d{2}:\\d{2}:\\d{2} GMT$`);

/**
 * Parse a Retry-After value into whole seconds to wait.
 *
 * - "120" → 120
 * - an HTTP date in the future → seconds until then (rounded up); in the past → 0
 * - missing, blank, negative, fractional, absurdly large, or unrecognised → null
 *
 * @param {string | null | undefined | { get(name: string): string | null }} value the header value, or a Headers object
 * @param {number | Date} [now] the current time; injected so tests do not depend on the clock
 * @returns {number | null}
 */
export function parseRetryAfter(value, now = Date.now()) {
  const raw = value !== null && typeof value === 'object' && typeof value.get === 'function' ? value.get('Retry-After') : value;
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (text === '') return null;

  if (/^\d+$/.test(text)) {
    const seconds = Number(text);
    return Number.isSafeInteger(seconds) && seconds <= MAX_RETRY_AFTER_SECONDS ? seconds : null;
  }

  if (!IMF_FIXDATE.test(text) && !RFC850_DATE.test(text)) return null;
  const target = Date.parse(text);
  if (Number.isNaN(target)) return null;
  if (IMF_FIXDATE.test(text) && new Date(target).toUTCString() !== text) return null; // e.g. 31 Feb, wrong weekday

  const nowMs = now instanceof Date ? now.getTime() : now;
  if (!Number.isFinite(nowMs)) return null;
  const seconds = Math.max(0, Math.ceil((target - nowMs) / 1000));
  return seconds <= MAX_RETRY_AFTER_SECONDS ? seconds : null;
}
