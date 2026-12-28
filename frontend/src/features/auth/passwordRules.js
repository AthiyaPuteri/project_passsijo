/**
 * The strong-password checklist of the registration form and of the password change (features/settings). Pure functions, no React.
 *
 * The length is the server's default minimum (PASSWORD_MIN_LENGTH = 15, backend guide §password policy). A server set to a longer minimum still
 * refuses a shorter password, and that refusal is shown at the field. The other three rules are this app's own: stricter than the server, never looser.
 * The 72-byte ceiling of the contract (utils/registerContract.js) is checked separately, as an error, not as a rule to tick.
 */
export const PASSWORD_MIN_LENGTH = 15;

export const PASSWORD_RULES = Object.freeze([
  Object.freeze({ id: 'length', test: (value) => [...value].length >= PASSWORD_MIN_LENGTH }),
  Object.freeze({ id: 'case', test: (value) => /\p{Lu}/u.test(value) && /\p{Ll}/u.test(value) }),
  Object.freeze({ id: 'number', test: (value) => /\p{Nd}/u.test(value) }),
  Object.freeze({ id: 'symbol', test: (value) => /[^\p{L}\p{Nd}\s]/u.test(value) }),
]);

/** Which rules `value` meets, by id. */
export function checkPassword(value) {
  const text = typeof value === 'string' ? value : '';
  return Object.fromEntries(PASSWORD_RULES.map((rule) => [rule.id, rule.test(text)]));
}

/** True when every rule is met. */
export const isStrongPassword = (value) => Object.values(checkPassword(value)).every(Boolean);
