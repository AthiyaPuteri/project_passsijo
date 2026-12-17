/**
 * Join class names, skipping falsy values.
 * Callers must pass complete Tailwind class strings (never build class names dynamically).
 * @param {...(string | false | null | undefined)} parts
 * @returns {string}
 */
export function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}
