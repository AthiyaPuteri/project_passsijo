/**
 * Identifier helpers (FE guide §11.3).
 * IDs are positive safe integers under the current API guide.
 * A large string ID is never silently rounded: it is rejected.
 */

/**
 * @param {unknown} value
 * @returns {boolean} true for a positive safe integer (number type).
 */
export function isValidId(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/**
 * Parse an ID from a route param (string).
 * Accepts only plain decimal digits without a leading zero, sign, space,
 * decimal point or exponent. Returns null when invalid or not a safe integer.
 * @param {unknown} param e.g. value from useParams()
 * @returns {number | null}
 */
export function parseRouteId(param) {
  if (typeof param !== 'string' || !/^[1-9]\d*$/.test(param)) {
    return null;
  }
  const id = Number(param);
  return Number.isSafeInteger(id) ? id : null;
}
