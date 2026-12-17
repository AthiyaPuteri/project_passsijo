/**
 * Turns every kind of failure into one AppError.
 *
 * Backend envelope (BE guide §4.4 and §11.3, backend/docs/openapi.yaml):
 *   { "error": { "code": "VALIDATION_FAILED", "message": "...", "details": [...] | {...}, "requestId": "..." } }
 * `details` is an array in the OpenAPI schema (`[{ location, field, issue, message }]`) and an
 * object in the BE guide examples (`{ required, available }`). Both are read; anything else is
 * dropped safely. Nothing from an unknown structure is ever copied into the message, so proxy
 * HTML, stack traces and unexpected payloads can not reach the screen.
 */

import { AppError, ERROR_CODES, emptyDetails } from './appError.js';
import { parseRetryAfter } from './retryAfter.js';

const FIELD_ERROR_KEYS = new Set(['location', 'field', 'issue', 'message']);
const FIGURE = /^-?\d{1,18}(\.\d{1,6})?$/;
const MAX_ENTRIES = 50;
const MAX_TEXT = 300;
const MAX_KEY = 60;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const BACKEND_CODE = /^[A-Z][A-Z0-9_]{1,63}$/;
const REQUEST_ID = /^[A-Za-z0-9._:-]{1,100}$/;
const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const STATUS_MESSAGES = {
  400: 'Permintaan tidak valid. Periksa data yang dimasukkan.',
  401: 'Sesi Anda tidak valid atau telah berakhir. Silakan masuk kembali.',
  403: 'Tindakan ini tidak tersedia untuk akun Anda.',
  404: 'Data yang diminta tidak ditemukan.',
  409: 'Permintaan bertentangan dengan keadaan saat ini.',
  413: 'Ukuran data terlalu besar.',
  415: 'Format data tidak didukung.',
  429: 'Terlalu banyak permintaan. Coba lagi beberapa saat lagi.',
  500: 'Terjadi kesalahan pada server. Coba lagi nanti.',
  503: 'Layanan sedang tidak tersedia. Coba lagi nanti.',
};

/** Safe, user-facing fallback text for a status. Never contains server text. */
export function defaultMessageForStatus(status) {
  if (Object.hasOwn(STATUS_MESSAGES, status)) return STATUS_MESSAGES[status];
  if (status >= 500) return STATUS_MESSAGES[500];
  return 'Permintaan gagal.';
}

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Trim, drop control characters and cut to a maximum length. Returns '' for non-strings. */
function cleanText(value, max = MAX_TEXT) {
  if (typeof value !== 'string') return '';
  let text = '';
  for (const char of value) {
    const code = char.codePointAt(0);
    text += code < 0x20 || code === 0x7f ? ' ' : char;
  }
  return text.trim().slice(0, max);
}

/** @returns {string | null} */
function textOrNull(value, max = MAX_TEXT) {
  const text = cleanText(value, max);
  return text === '' ? null : text;
}

/** @returns {string | null} a request id that is safe to show and log, or null */
export function cleanRequestId(value) {
  return typeof value === 'string' && REQUEST_ID.test(value.trim()) ? value.trim() : null;
}

function toFieldError(entry) {
  if (typeof entry === 'string') {
    const message = textOrNull(entry);
    return message ? { location: null, field: null, issue: null, message } : null;
  }
  if (!isPlainObject(entry)) return null;
  const fieldError = {
    location: textOrNull(entry.location, MAX_KEY),
    field: textOrNull(entry.field, MAX_KEY * 2),
    issue: textOrNull(entry.issue, MAX_KEY * 2),
    message: textOrNull(entry.message),
  };
  const hasContent = fieldError.field || fieldError.issue || fieldError.message;
  if (!hasContent) return null;
  // The figures that explain the issue (GET /orders/estimate and POST /orders: `lowerLimit`, `upperLimit`, `priceStep`, ...): FIGURES only (a number, or text that is a number), never other text, and only when the server sent any.
  const values = pickPrimitiveValues(Object.fromEntries(Object.entries(entry).filter(([key, value]) => !FIELD_ERROR_KEYS.has(key) && (typeof value === 'number' || (typeof value === 'string' && FIGURE.test(value))))));
  return Object.keys(values).length > 0 ? { ...fieldError, values } : fieldError;
}

function pickPrimitiveValues(source) {
  const values = {};
  for (const [key, value] of Object.entries(source).slice(0, MAX_ENTRIES)) {
    const safeKey = key.slice(0, MAX_KEY);
    if (safeKey === '' || UNSAFE_KEYS.has(safeKey)) continue;
    if (typeof value === 'string') values[safeKey] = cleanText(value);
    else if (typeof value === 'number' && Number.isFinite(value)) values[safeKey] = value;
    else if (typeof value === 'boolean' || value === null) values[safeKey] = value;
    // nested objects, arrays and functions are dropped: they are not safe to show as they are
  }
  return values;
}

/**
 * Normalize `error.details` into one shape.
 *
 * - array  → kind "array": entries become field errors; entries that are not objects or strings are skipped
 * - object → kind "object": only primitive values are kept
 * - missing (undefined or null) → kind "none"
 * - anything else (a string, a number) → kind "unknown", nothing kept
 *
 * @param {unknown} raw
 * @returns {import('./appError.js').ErrorDetails}
 */
export function normalizeDetails(raw) {
  if (raw === undefined || raw === null) return emptyDetails('none');
  if (Array.isArray(raw)) {
    const fieldErrors = [];
    for (const entry of raw.slice(0, MAX_ENTRIES)) {
      const fieldError = toFieldError(entry);
      if (fieldError) fieldErrors.push(fieldError);
    }
    return { kind: 'array', fieldErrors, values: {} };
  }
  if (isPlainObject(raw)) return { kind: 'object', fieldErrors: [], values: pickPrimitiveValues(raw) };
  return emptyDetails('unknown');
}

function readHeader(headers, name) {
  return headers && typeof headers.get === 'function' ? headers.get(name) : null;
}

// For a request that changes data, these mean "the server may or may not have done it":
// - NETWORK_ERROR, REQUEST_TIMEOUT, REQUEST_ABORTED: the request was sent, the answer never arrived
// - INVALID_RESPONSE: a success status whose body could not be read (FE guide §12.3 step 9: "malformed success response")
// - OUTCOME_UNCONFIRMED (503), REQUEST_IN_PROGRESS (409), ORDER_STATUS_UNCERTAIN (409): backend codes that say the
//   outcome is unknown or still running and that the same request may be sent again with the same Idempotency-Key
//   (backend/docs/openapi.yaml, parameter Idempotency-Key)
const UNCERTAIN_CODES = new Set([
  ERROR_CODES.NETWORK_ERROR,
  ERROR_CODES.REQUEST_TIMEOUT,
  ERROR_CODES.REQUEST_ABORTED,
  ERROR_CODES.INVALID_RESPONSE,
  'OUTCOME_UNCONFIRMED',
  'REQUEST_IN_PROGRESS',
  'ORDER_STATUS_UNCERTAIN',
]);

// A 502 or 504 is uncertain only when the answer can not be interpreted safely: a proxy page, JSON that is
// not the error envelope, or an envelope without a usable code. A gateway answer that carries a real backend
// code is the backend's own interpretable answer and follows that code.
const UNINTERPRETABLE_CODES = new Set([
  ERROR_CODES.NON_JSON_ERROR_RESPONSE,
  ERROR_CODES.INVALID_ERROR_RESPONSE,
  ERROR_CODES.HTTP_ERROR,
]);

/**
 * Decide whether the server may have done the work although the caller did not get a clear answer.
 * Only methods that change data (POST, PUT, PATCH, DELETE) can be uncertain; a read never is.
 * An ordinary HTTP error (400, 401, 403, 404, a business rejection, a plain 500) is NOT uncertain:
 * it follows the backend contract. Nothing here retries anything.
 *
 * @param {object} input
 * @param {string} input.code error code
 * @param {string} input.method request method
 * @param {number | null} [input.status] HTTP status, when there was a response
 * @param {boolean} [input.sent=true] false when the request never left the client (for example a signal that was already aborted)
 * @returns {boolean}
 */
export function isOutcomeUncertain({ code, method, status = null, sent = true }) {
  if (!sent) return false;
  if (!UNSAFE_METHODS.has(String(method).toUpperCase())) return false;
  if (UNCERTAIN_CODES.has(code)) return true;
  return (status === 502 || status === 504) && UNINTERPRETABLE_CODES.has(code);
}

/**
 * Build the AppError for a response with an error status.
 *
 * @param {object} response
 * @param {number} response.status
 * @param {{ get(name: string): string | null }} [response.headers]
 * @param {unknown} [response.json] the parsed JSON body, or undefined when the body was not JSON
 * @param {string} [response.method] request method (decides outcomeUncertain)
 * @param {number | Date} [response.now] injected clock for Retry-After dates
 * @returns {AppError}
 */
export function createApiError({ status, headers, json, method = 'GET', now }) {
  const retryAfterSeconds = parseRetryAfter(readHeader(headers, 'Retry-After'), now);
  const headerRequestId = cleanRequestId(readHeader(headers, 'X-Request-Id'));
  const envelope = isPlainObject(json) && isPlainObject(json.error) ? json.error : null;

  let code;
  let message;
  let details;
  let requestId;

  if (envelope) {
    code = typeof envelope.code === 'string' && BACKEND_CODE.test(envelope.code) ? envelope.code : ERROR_CODES.HTTP_ERROR;
    message = cleanText(envelope.message) || defaultMessageForStatus(status);
    details = normalizeDetails(envelope.details);
    requestId = cleanRequestId(envelope.requestId) ?? headerRequestId;
  } else {
    // JSON of another shape, or not JSON at all (a proxy page, plain text, empty body).
    // The body is deliberately not used for anything user-visible.
    code = json === undefined ? ERROR_CODES.NON_JSON_ERROR_RESPONSE : ERROR_CODES.INVALID_ERROR_RESPONSE;
    message = defaultMessageForStatus(status);
    details = emptyDetails('none');
    requestId = headerRequestId;
  }

  return new AppError(message, {
    status,
    code,
    details,
    requestId,
    retryAfterSeconds,
    outcomeUncertain: isOutcomeUncertain({ code, method, status }),
  });
}

function isAbortLike(error) {
  return typeof error === 'object' && error !== null && error.name === 'AbortError';
}

function isTimeoutLike(error) {
  return typeof error === 'object' && error !== null && error.name === 'TimeoutError';
}

/**
 * Turn anything that was thrown into an AppError.
 *
 * @param {unknown} error
 * @param {object} [context]
 * @param {string} [context.method] request method (decides outcomeUncertain)
 * @param {boolean} [context.transport] true when the error came from fetch itself: a TypeError then means "network failure"
 * @param {boolean} [context.sent=true] false when the request never left the client, so its outcome can not be uncertain
 * @returns {AppError}
 */
export function normalizeError(error, { method = 'GET', transport = false, sent = true } = {}) {
  if (error instanceof AppError) return error;

  if (isAbortLike(error)) {
    return new AppError('Permintaan dibatalkan.', {
      code: ERROR_CODES.REQUEST_ABORTED,
      outcomeUncertain: isOutcomeUncertain({ code: ERROR_CODES.REQUEST_ABORTED, method, sent }),
      cause: error,
    });
  }
  if (isTimeoutLike(error)) {
    return new AppError('Permintaan melebihi batas waktu. Coba lagi.', {
      code: ERROR_CODES.REQUEST_TIMEOUT,
      outcomeUncertain: isOutcomeUncertain({ code: ERROR_CODES.REQUEST_TIMEOUT, method, sent }),
      cause: error,
    });
  }
  if (transport && error instanceof TypeError) {
    return new AppError('Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.', {
      code: ERROR_CODES.NETWORK_ERROR,
      outcomeUncertain: isOutcomeUncertain({ code: ERROR_CODES.NETWORK_ERROR, method, sent }),
      cause: error,
    });
  }
  return new AppError('Terjadi kesalahan yang tidak terduga.', { code: ERROR_CODES.UNKNOWN_ERROR, cause: error });
}
