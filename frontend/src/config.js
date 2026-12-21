/**
 * Application configuration read from Vite environment variables (FE guide §22.4).
 *
 * Only public build inputs belong here: every VITE_* value is bundled into the browser code.
 * Never put a secret in them. The variable names are the ones already listed in .env.example.
 *
 * `parseConfig` is a pure function (easy to test). `getConfig` applies it to `import.meta.env`.
 * All problems are collected and reported together in one ConfigError so that a developer can
 * fix the whole file in one go. Values are never silently "repaired": a wrong value is an error.
 */

/** @typedef {'mock' | 'real'} ApiMode */
/** @typedef {'development' | 'test' | 'staging' | 'production'} AppEnvironment */
/**
 * @typedef {object} AppConfig
 * @property {ApiMode} apiMode
 * @property {boolean} isMock
 * @property {boolean} isReal
 * @property {string} apiBaseUrl API base without a trailing slash, e.g. "/api/v1"
 * @property {AppEnvironment} appEnv
 * @property {{ ai: boolean, push: boolean, orderSubmission: boolean }} features feature flags. `ai` and `push` only hide or show UI. `orderSubmission` (VITE_ENABLE_ORDER_SUBMISSION) also gates the
 *   customer's order SUBMISSION itself (Batch 17b-PM): the review, the send and the service that posts; a missing value means OFF, in every mode, and it is turned on only by saying so
 */

export const API_MODES = Object.freeze(['mock', 'real']);

/** Used only in mock mode when VITE_API_BASE_URL is empty. A real mode never falls back silently. */
export const DEFAULT_MOCK_API_BASE_URL = '/api/v1';

// NOT DOCUMENTED: the allowed values of VITE_APP_ENV. The FE guide example uses "DEV" and
// .env.example uses "development", so a small set of aliases is accepted (case-insensitive).
const APP_ENV_ALIASES = Object.freeze({
  dev: 'development',
  development: 'development',
  test: 'test',
  staging: 'staging',
  prod: 'production',
  production: 'production',
});

const TRUE_VALUES = new Set(['true', '1']);
const FALSE_VALUES = new Set(['false', '0']);

export class ConfigError extends Error {
  /** @param {string[]} problems one human-readable line per problem */
  constructor(problems) {
    super(`Invalid frontend configuration:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
    /** @type {string[]} */
    this.problems = problems;
  }
}

/**
 * Parse a boolean environment value explicitly.
 * Accepts "true", "false", "1" and "0" (case-insensitive, surrounding spaces ignored).
 * `Boolean("false")` is true, so it must never be used for this.
 *
 * @param {unknown} value
 * @returns {boolean | undefined} undefined when the value is missing or blank
 * @throws {TypeError} for any other value
 */
export function parseBoolean(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new TypeError('expected "true", "false", "1" or "0"');
  const text = value.trim().toLowerCase();
  if (text === '') return undefined;
  if (TRUE_VALUES.has(text)) return true;
  if (FALSE_VALUES.has(text)) return false;
  throw new TypeError('expected "true", "false", "1" or "0"');
}

/**
 * Validate an API base: a path like "/api/v1" or an absolute http(s) URL.
 * Returns it without a trailing slash, or null when it is not acceptable.
 * Rejected: protocol-relative URLs, credentials, query, hash, whitespace, "..", encoded dots or slashes
 * (%2e, %2f, %5c), other protocols.
 *
 * @param {string} value
 * @returns {string | null}
 */
export function normalizeApiBaseUrl(value) {
  const text = value.trim();
  // Encoded dot segments and separators (%2e, %2f, %5c) are rejected too: a browser resolves "%2e%2e" like "..".
  if (/\s/.test(text) || text.includes('\\') || text.includes('..') || /%(?:2e|2f|5c)/i.test(text)) return null;

  if (text.startsWith('/')) {
    if (text.startsWith('//') || /[?#]/.test(text)) return null;
    return text.replace(/\/+$/, '');
  }

  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

function readText(env, name) {
  const value = env[name];
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value.trim() : String(value);
}

/**
 * Build and validate the configuration from an environment object.
 *
 * @param {Record<string, unknown>} env e.g. import.meta.env (DEV / PROD are real booleans there)
 * @returns {Readonly<AppConfig>}
 * @throws {ConfigError} listing every problem found
 */
export function parseConfig(env) {
  const source = env ?? {};
  const isDev = source.DEV === true;
  const problems = [];

  // VITE_API_MODE
  let apiMode;
  const rawMode = readText(source, 'VITE_API_MODE').toLowerCase();
  if (rawMode === '') {
    if (isDev) apiMode = 'mock'; // mock-first: a fresh checkout works without a .env file
    else problems.push('VITE_API_MODE is required in a production build (use "mock" or "real").');
  } else if (API_MODES.includes(rawMode)) {
    apiMode = rawMode;
  } else {
    problems.push(`VITE_API_MODE must be "mock" or "real" (received "${rawMode.slice(0, 40)}").`);
  }

  // VITE_APP_ENV
  let appEnv;
  const rawEnv = readText(source, 'VITE_APP_ENV').toLowerCase();
  if (rawEnv === '') {
    if (isDev) appEnv = 'development';
    else problems.push('VITE_APP_ENV is required in a production build (development, test, staging or production).');
  } else if (Object.hasOwn(APP_ENV_ALIASES, rawEnv)) {
    appEnv = APP_ENV_ALIASES[rawEnv];
  } else {
    problems.push(
      `VITE_APP_ENV must be one of ${Object.keys(APP_ENV_ALIASES).join(', ')} (received "${rawEnv.slice(0, 40)}").`,
    );
  }

  // VITE_API_BASE_URL (the value is never echoed: a URL may carry credentials by mistake)
  let apiBaseUrl;
  const rawBase = readText(source, 'VITE_API_BASE_URL');
  if (rawBase === '') {
    if (apiMode === 'mock') apiBaseUrl = DEFAULT_MOCK_API_BASE_URL;
    else if (apiMode === 'real') {
      problems.push('VITE_API_BASE_URL is required when VITE_API_MODE is "real" (for example "/api/v1").');
    }
  } else {
    apiBaseUrl = normalizeApiBaseUrl(rawBase) ?? undefined;
    if (apiBaseUrl === undefined) {
      problems.push(
        'VITE_API_BASE_URL must be a path such as "/api/v1" or an absolute http(s) URL without credentials, query or hash.',
      );
    }
  }

  // Feature flags (UI only)
  const features = { ai: false, push: false, orderSubmission: false };
  for (const [key, name] of [
    ['ai', 'VITE_ENABLE_AI'],
    ['push', 'VITE_ENABLE_PUSH'],
    ['orderSubmission', 'VITE_ENABLE_ORDER_SUBMISSION'],
  ]) {
    try {
      features[key] = parseBoolean(source[name]) ?? false;
    } catch {
      problems.push(`${name} must be "true", "false", "1" or "0" (received "${readText(source, name).slice(0, 40)}").`);
    }
  }

  if (problems.length > 0) throw new ConfigError(problems);

  return Object.freeze({
    apiMode,
    isMock: apiMode === 'mock',
    isReal: apiMode === 'real',
    apiBaseUrl,
    appEnv,
    features: Object.freeze(features),
  });
}

/**
 * The configuration of the running app.
 * @param {Record<string, unknown>} [env]
 * @returns {Readonly<AppConfig>}
 * @throws {ConfigError}
 */
export function getConfig(env = import.meta.env) {
  return parseConfig(env);
}
