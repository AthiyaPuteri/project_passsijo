/**
 * Date/time helpers (FE guide §11.4).
 *
 * Two different things, never mixed:
 *  - an INSTANT: a UTC timestamp string ending in "Z", rendered in Asia/Jakarta;
 *  - a BUSINESS DATE: a "YYYY-MM-DD" calendar string, handled as text only so
 *    the browser's timezone can never shift it.
 *
 * Nothing here reads the current time; callers/tests pass values in.
 * Nothing here computes settlement dates (T+2 depends on holidays/calendar).
 */

export const DISPLAY_TIME_ZONE = 'Asia/Jakarta';

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** The short month names of a language (src/i18n); Indonesian for anything else. */
const monthsOf = (language) => (language === 'en' ? MONTHS_EN : MONTHS_ID);

const UTC_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?Z$/;
const BUSINESS_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const jakartaParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: DISPLAY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function isRealCalendarDate(year, month, day) {
  if (month < 1 || month > 12 || day < 1) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  // Date.UTC maps years 0–99 to 1900–1999, so fix the year explicitly.
  probe.setUTCFullYear(year);
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * Parse a strict UTC instant ("2026-12-14T08:30:00Z", optional fraction).
 * @param {unknown} value
 * @returns {Date | null} null when malformed or not a real date/time.
 */
export function parseUtcInstant(value) {
  if (typeof value !== 'string') return null;
  const match = UTC_INSTANT.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  if (!isRealCalendarDate(year, month, day) || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Read an instant as Asia/Jakarta calendar/clock fields.
 * @param {string} value UTC instant ending in Z
 * @returns {Record<string, string>}
 * @throws {Error} INVALID_INSTANT
 */
function toJakartaFields(value) {
  const date = parseUtcInstant(value);
  if (!date) throw new Error('INVALID_INSTANT');
  return Object.fromEntries(
    jakartaParts.formatToParts(date).map(({ type, value: part }) => [type, part]),
  );
}

function clock(parts, withSeconds, language) {
  // The prototype uses a dot between hour and minute: "14.06"; English writes "14:06".
  const mark = language === 'en' ? ':' : '.';
  return `${parts.hour}${mark}${parts.minute}${withSeconds ? `${mark}${parts.second}` : ''}`;
}

/**
 * Format a UTC instant in Asia/Jakarta as "14 Des 2026, 14.06 WIB"
 * (or "14 Des 2026, 14.06.45 WIB" with seconds).
 * `null`/`undefined` stay `null` (unknown is not an error and not epoch).
 * @param {string | null | undefined} value UTC instant ending in Z
 * @param {{ withSeconds?: boolean, language?: string }} [options] language: 'en' writes "14 Dec 2026, 14:06 WIB"
 * @returns {string | null}
 * @throws {Error} INVALID_INSTANT for a non-null malformed value
 */
export function formatInstant(value, { withSeconds = false, language = 'id' } = {}) {
  if (value === null || value === undefined) return null;
  const parts = toJakartaFields(value);
  const day = String(Number(parts.day));
  const month = monthsOf(language)[Number(parts.month) - 1];
  return `${day} ${month} ${parts.year}, ${clock(parts, withSeconds, language)} WIB`;
}

/**
 * Format only the Jakarta clock time, e.g. "14.05 WIB".
 * @param {string | null | undefined} value UTC instant ending in Z
 * @param {{ withSeconds?: boolean }} [options]
 * @returns {string | null}
 * @throws {Error} INVALID_INSTANT for a non-null malformed value
 */
export function formatTime(value, { withSeconds = false, language = 'id' } = {}) {
  if (value === null || value === undefined) return null;
  return `${clock(toJakartaFields(value), withSeconds, language)} WIB`;
}

/**
 * Calendar day (Asia/Jakarta) of an instant, as "YYYY-MM-DD".
 * @param {string | Date} value UTC instant string ending in Z, or a Date
 * @returns {string}
 * @throws {Error} INVALID_INSTANT
 */
export function jakartaDay(value) {
  const date = value instanceof Date ? value : parseUtcInstant(value);
  if (!date || Number.isNaN(date.getTime())) throw new Error('INVALID_INSTANT');
  const parts = Object.fromEntries(
    jakartaParts.formatToParts(date).map(({ type, value: part }) => [type, part]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * True when two instants fall on the same calendar day in Asia/Jakarta.
 * Neither value is read from the clock here: the caller passes "now" in.
 * @param {string | Date} value UTC instant string ending in Z, or a Date
 * @param {string | Date} reference UTC instant string ending in Z, or a Date
 * @returns {boolean}
 * @throws {Error} INVALID_INSTANT when either value is not a valid instant
 */
export function isSameJakartaDay(value, reference) {
  return jakartaDay(value) === jakartaDay(reference);
}

/** The `kind` of a Timestamp. Same Jakarta day as "now": time only ("14.05 WIB"); any other day: date and time. */
export function asOfKind(asOf, now) {
  try {
    return isSameJakartaDay(asOf, now) ? 'time' : 'datetime';
  } catch {
    return 'datetime'; // invalid values are reported by Timestamp itself
  }
}

/**
 * Validate a business date: a real calendar date, not just a pattern match.
 * @param {unknown} value "YYYY-MM-DD"
 * @returns {boolean}
 */
export function isValidBusinessDate(value) {
  if (typeof value !== 'string') return false;
  const match = BUSINESS_DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  return year >= 1 && isRealCalendarDate(year, month, day);
}

/**
 * Format a business date as "14 Des 2026" using string parts only
 * (no Date object, so no timezone shift). `null`/`undefined` stay `null`.
 * @param {string | null | undefined} value "YYYY-MM-DD"
 * @returns {string | null}
 * @throws {Error} INVALID_BUSINESS_DATE for a non-null invalid value
 */
export function formatBusinessDate(value, { language = 'id' } = {}) {
  if (value === null || value === undefined) return null;
  if (!isValidBusinessDate(value)) throw new Error('INVALID_BUSINESS_DATE');
  const [year, month, day] = value.split('-');
  return `${Number(day)} ${monthsOf(language)[Number(month) - 1]} ${year}`;
}
