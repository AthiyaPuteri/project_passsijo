/**
 * The page number of an address (`?page=3`): a plain positive whole number of up to six digits. Anything else (missing, empty, 0, -1, 2.5, "abc", "1e3",
 * "01", a huge number) is page 1, so a hand-edited address can never ask the server for a nonsense page.
 * @param {unknown} value the raw text of the parameter
 * @returns {number}
 */
export function parsePageParam(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{0,5}$/.test(value)) return 1;
  return Number(value);
}
