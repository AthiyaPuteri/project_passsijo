/**
 * Text boundary helpers (FE guide §11.3).
 * Oracle columns may use BYTE semantics, so a UI limit must count UTF-8 bytes,
 * not characters. The actual limit per field comes from the contract/schema
 * mapping — there is no global limit here.
 */

const encoder = new TextEncoder();

/**
 * @param {string} text
 * @returns {number} UTF-8 byte length.
 */
export function utf8ByteLength(text) {
  if (typeof text !== 'string') {
    throw new TypeError('EXPECTED_STRING');
  }
  return encoder.encode(text).length;
}

/**
 * @param {string} text
 * @param {number} maxBytes positive integer limit from the field's contract
 * @returns {boolean} true if text fits within maxBytes UTF-8 bytes.
 */
export function fitsByteLimit(text, maxBytes) {
  if (!Number.isInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError('INVALID_LIMIT');
  }
  return utf8ByteLength(text) <= maxBytes;
}

/**
 * Cut text to at most maxBytes UTF-8 bytes without splitting a code point.
 * @param {string} text
 * @param {number} maxBytes
 * @returns {string}
 */
export function truncateToByteLimit(text, maxBytes) {
  if (!Number.isInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError('INVALID_LIMIT');
  }
  let used = 0;
  let result = '';
  for (const char of text) {
    const size = encoder.encode(char).length;
    if (used + size > maxBytes) break;
    used += size;
    result += char;
  }
  return result;
}
