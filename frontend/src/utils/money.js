/**
 * Exact-money helpers (FE guide §11.1–11.2).
 *
 * Money is a canonical two-decimal string such as "5000.00" or "-12.50".
 * Never use Number / parseFloat / parseInt to prepare or compute money.
 * `null` means "unknown / not provided" and is never converted to zero:
 * every function here throws on non-string input instead of guessing.
 */

const CANONICAL_MONEY = /^-?(0|[1-9]\d*)\.\d{2}$/;

/**
 * @param {unknown} value
 * @returns {boolean} true if `value` is a canonical two-decimal money string.
 */
export function isCanonicalMoney(value) {
  return typeof value === 'string' && CANONICAL_MONEY.test(value);
}

/**
 * Convert canonical money to integer minor units (1/100) as BigInt.
 * @param {string} value e.g. "5000.00"
 * @returns {bigint}
 * @throws {Error} INVALID_MONEY
 */
export function moneyToMinor(value) {
  if (!isCanonicalMoney(value)) {
    throw new Error('INVALID_MONEY');
  }
  const negative = value.startsWith('-');
  const [whole, fraction] = (negative ? value.slice(1) : value).split('.');
  const units = BigInt(whole) * 100n + BigInt(fraction);
  return negative ? -units : units;
}

/**
 * Convert integer minor units back to canonical money.
 * @param {bigint} value
 * @returns {string}
 * @throws {Error} EXPECTED_BIGINT
 */
export function minorToMoney(value) {
  if (typeof value !== 'bigint') {
    throw new Error('EXPECTED_BIGINT');
  }
  const negative = value < 0n;
  const magnitude = negative ? -value : value;
  return `${negative ? '-' : ''}${magnitude / 100n}.${String(magnitude % 100n).padStart(2, '0')}`;
}

/**
 * Format canonical money for display, following the FigCraft prototype:
 * "Rp10.492.500,00" (no space after "Rp"). Both fractional digits are kept;
 * no floating-point conversion. This is presentation only: the stored value
 * stays the canonical string. The sign is an ASCII hyphen here; the UI layer
 * (MoneyText) swaps it for U+2212.
 *
 * @param {string} value canonical money
 * @param {{ symbol?: boolean, signed?: boolean }} [options]
 *   symbol: false → number only ("5.500,00"); signed: true → "+" before positive values
 * @returns {string}
 * @throws {Error} INVALID_MONEY
 */
export function formatIDR(value, { symbol = true, signed = false } = {}) {
  const units = moneyToMinor(value);
  const negative = units < 0n;
  const magnitude = negative ? -units : units;
  const whole = (magnitude / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const fraction = String(magnitude % 100n).padStart(2, '0');
  let sign = '';
  if (negative) sign = '-';
  else if (signed && units > 0n) sign = '+';
  return `${sign}${symbol ? 'Rp' : ''}${whole},${fraction}`;
}

/**
 * @param {string} value canonical money
 * @returns {boolean} true when strictly greater than zero.
 * @throws {Error} INVALID_MONEY
 */
export function isPositiveMoney(value) {
  return moneyToMinor(value) > 0n;
}

/**
 * Compare two canonical money strings exactly.
 * @param {string} a
 * @param {string} b
 * @returns {-1 | 0 | 1}
 * @throws {Error} INVALID_MONEY
 */
export function compareMoney(a, b) {
  const x = moneyToMinor(a);
  const y = moneyToMinor(b);
  if (x < y) return -1;
  if (x > y) return 1;
  return 0;
}

/**
 * Direction of a signed canonical money value.
 * @param {string} value canonical money
 * @returns {'up' | 'down' | 'flat'} positive, negative, or exactly zero
 * @throws {Error} INVALID_MONEY
 */
export function moneyDirection(value) {
  const units = moneyToMinor(value);
  if (units > 0n) return 'up';
  if (units < 0n) return 'down';
  return 'flat';
}

/**
 * Parse Indonesian-style money input into a canonical money string.
 *
 * Policy (documented, deliberately strict — ambiguous input is rejected):
 *  - "." is ONLY a thousands separator and must form valid groups of three
 *    ("1.500" = 1500.00; "1.5" and "1.50" are rejected, never guessed).
 *  - "," is ONLY the decimal separator, with 1–2 digits after it.
 *  - A currency symbol ("Rp") is NOT part of the input format and is rejected.
 *  - Leading/trailing whitespace around the whole value is ignored.
 *  - A leading "-" is accepted only when `allowNegative` is true.
 *  - Leading zeros ("007"), empty input, exponents and other symbols are rejected.
 *
 * @param {unknown} input raw text from an input field
 * @param {{ allowNegative?: boolean }} [options]
 * @returns {{ ok: true, value: string } | { ok: false, code: 'EMPTY' | 'INVALID_FORMAT' | 'NEGATIVE_NOT_ALLOWED' }}
 */
export function parseMoneyInput(input, { allowNegative = false } = {}) {
  if (typeof input !== 'string') {
    return { ok: false, code: 'INVALID_FORMAT' };
  }
  let text = input.trim();
  if (text === '') {
    return { ok: false, code: 'EMPTY' };
  }

  let negative = false;
  if (text.startsWith('-')) {
    negative = true;
    text = text.slice(1).trim();
  }

  // whole part: ungrouped digits, or groups of three separated by "."
  const match = /^(0|[1-9]\d*|[1-9]\d{0,2}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(text);
  if (!match) {
    return { ok: false, code: 'INVALID_FORMAT' };
  }
  if (negative && !allowNegative) {
    return { ok: false, code: 'NEGATIVE_NOT_ALLOWED' };
  }

  const whole = match[1].replaceAll('.', '');
  const fraction = (match[2] ?? '').padEnd(2, '0');
  const isZero = whole === '0' && fraction === '00';
  const value = `${negative && !isZero ? '-' : ''}${whole}.${fraction}`;
  return { ok: true, value };
}
