/**
 * One shared development warning for an unknown option (variant, tone, size, …).
 * Components fall back to a safe default and tell the developer; nothing is logged in production.
 *
 * @param {string} component e.g. "Button"
 * @param {string} prop e.g. "variant"
 * @param {unknown} value the value that was passed
 * @param {string} fallback the value actually used
 */
export function warnUnknownOption(component, prop, value, fallback) {
  if (import.meta.env.DEV) {
    console.warn(`${component}: unknown ${prop} "${String(value)}", using "${fallback}"`);
  }
}
