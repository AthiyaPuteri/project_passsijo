/**
 * Freeze an object tree. The dataset is shared by every handler and every test, so nothing may change it:
 * handlers return clones, and a handler that tried to modify the dataset would throw in strict mode.
 * @template T
 * @param {T} value
 * @returns {T}
 */
export function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}
