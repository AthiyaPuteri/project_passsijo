/**
 * The pure half of src/i18n: no React and no store, so models, contracts and utilities can use it (they get the language as an argument).
 * Screens use the hooks of src/i18n/index.js, which re-exports all of this.
 */

export const LANGUAGES = Object.freeze(['id', 'en']);
export const DEFAULT_LANGUAGE = 'id';

/** How numbers and dates are written in each language (Intl locale). */
export const NUMBER_LOCALES = Object.freeze({ id: 'id-ID', en: 'en-US' });

/** The name of each language in that language: what the language switch shows. */
export const LANGUAGE_NAMES = Object.freeze({ id: 'Indonesia', en: 'English' });

/**
 * Texts joined into one paragraph. A text of one sentence has no full stop of its own (src/i18n/README.md); only here, next to another one, does it get one.
 *
 * @param {...(string | null | undefined | false)} texts what is empty is left out
 * @returns {string}
 */
export function sentences(...texts) {
  const said = texts.filter(Boolean).map((text) => text.trim());
  return said.length < 2 ? said.join('') : said.map((text) => (/[.!?…]$/.test(text) ? text : `${text}.`)).join(' ');
}

/**
 * The sentences of one folder, in every language. Indonesian is the reference: src/i18n/messages.test.js checks that English
 * has exactly the same keys and the same `{gaps}`.
 *
 * @template {Record<string, string | ((values: object) => string)>} T
 * @param {{ id: T, en: T }} lists
 * @returns {Readonly<{ id: T, en: T }>}
 */
export function defineMessages(lists) {
  return Object.freeze({ id: Object.freeze({ ...lists.id }), en: Object.freeze({ ...lists.en }) });
}

/**
 * One sentence in one language, its `{gaps}` filled. An unknown key is a mistake in the code: it throws, so a test finds it.
 *
 * @param {{ id: object, en: object }} messages from defineMessages
 * @param {string} language
 * @param {string} key
 * @param {Record<string, string | number>} [values]
 * @returns {string}
 */
export function translate(messages, language, key, values = {}) {
  const list = messages[language] ?? messages[DEFAULT_LANGUAGE];
  const text = Object.hasOwn(list, key) ? list[key] : messages[DEFAULT_LANGUAGE][key];
  if (text === undefined) throw new Error(`Unknown message "${key}".`);
  if (typeof text === 'function') return text(values);
  return text.replace(/\{(\w+)\}/g, (gap, name) => (Object.hasOwn(values, name) ? String(values[name]) : gap));
}

/** `translate` bound to one word list and one language: what a model uses inside one call. */
export const wordsIn = (messages, language) => (key, values) => translate(messages, language, key, values);
