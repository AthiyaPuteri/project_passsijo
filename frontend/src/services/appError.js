/**
 * The one error type the frontend throws for anything that goes wrong while talking to the API.
 *
 * The fields below are frontend fields (FE guide §8.2). They are not a claim about the backend
 * JSON; the backend envelope is { error: { code, message, details, requestId } } and is turned
 * into these fields by errorNormalizer.js.
 */

/** Stable machine codes created by the frontend itself. Backend codes (for example VALIDATION_FAILED) pass through unchanged. */
export const ERROR_CODES = Object.freeze({
  NETWORK_ERROR: 'NETWORK_ERROR', // fetch rejected: no usable HTTP response
  REQUEST_ABORTED: 'REQUEST_ABORTED', // the caller aborted (AbortController); usually not an error to show
  REQUEST_TIMEOUT: 'REQUEST_TIMEOUT', // an AbortSignal.timeout() fired
  INVALID_REQUEST: 'INVALID_REQUEST', // programming error: bad path, body, method or option
  INVALID_RESPONSE: 'INVALID_RESPONSE', // a success status with a body that could not be read as promised
  NON_JSON_ERROR_RESPONSE: 'NON_JSON_ERROR_RESPONSE', // an error status with HTML/text (proxy, gateway)
  INVALID_ERROR_RESPONSE: 'INVALID_ERROR_RESPONSE', // an error status with JSON that is not the error envelope
  HTTP_ERROR: 'HTTP_ERROR', // an error envelope without a usable code
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
  DOWNLOAD_FAILED: 'DOWNLOAD_FAILED',
  DOWNLOAD_UNSUPPORTED: 'DOWNLOAD_UNSUPPORTED',
});

/** An error status that does not carry a code of the BIONS server: a page or JSON of something in front of it (proxy, gateway, web filter). It says nothing about the request itself. */
export const UNINTERPRETABLE_CODES = Object.freeze([ERROR_CODES.NON_JSON_ERROR_RESPONSE, ERROR_CODES.INVALID_ERROR_RESPONSE, ERROR_CODES.HTTP_ERROR]);

/**
 * One normalized field-level problem, from the array form of error.details.
 * @typedef {object} FieldError
 * @property {'params' | 'query' | 'body' | string | null} location
 * @property {string | null} field
 * @property {string | null} issue machine reason, e.g. "INVALID_LOT_MULTIPLE"
 * @property {string | null} message
 * @property {Record<string, string | number | boolean | null>} [values] the figures that explain the issue (for example `lowerLimit`), only when the server sent any
 */

/**
 * error.details in one fixed shape, whatever form the server used.
 * @typedef {object} ErrorDetails
 * @property {'none' | 'array' | 'object' | 'unknown'} kind the form the server sent
 * @property {FieldError[]} fieldErrors from the array form (empty otherwise)
 * @property {Record<string, string | number | boolean | null>} values from the object form: only primitive values (empty otherwise)
 */

/**
 * @typedef {object} AppErrorOptions
 * @property {number | null} [status] HTTP status, or null when there was no HTTP response
 * @property {string} [code] machine code (backend code or one of ERROR_CODES)
 * @property {ErrorDetails} [details]
 * @property {string | null} [requestId] backend request id (error.requestId or X-Request-Id)
 * @property {number | null} [retryAfterSeconds] parsed Retry-After, in seconds
 * @property {boolean} [outcomeUncertain] true when a request that changes data may or may not have been done by the server (see isOutcomeUncertain)
 * @property {unknown} [cause] the original error, kept for debugging
 */

/** @returns {ErrorDetails} */
export function emptyDetails(kind = 'none') {
  return { kind, fieldErrors: [], values: {} };
}

export class AppError extends Error {
  /**
   * @param {string} message safe text for the user (never raw server text such as HTML or a stack)
   * @param {AppErrorOptions} [options]
   */
  constructor(message, options = {}) {
    const { status = null, code = ERROR_CODES.UNKNOWN_ERROR, details, requestId = null, retryAfterSeconds = null, outcomeUncertain = false, cause } = options;
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'AppError';
    /** @type {number | null} */
    this.status = status;
    /** @type {string} */
    this.code = code;
    /** @type {ErrorDetails} */
    this.details = details ?? emptyDetails();
    /** @type {string | null} */
    this.requestId = requestId;
    /** @type {number | null} */
    this.retryAfterSeconds = retryAfterSeconds;
    /** @type {boolean} */
    this.outcomeUncertain = outcomeUncertain;
  }
}

/**
 * True when the error means "the caller cancelled the request" (an aborted AbortController).
 * Recognises our own AppError and the raw AbortError a fetch implementation throws.
 * A timeout is NOT an abort: it has its own code, REQUEST_TIMEOUT.
 *
 * @param {unknown} error
 * @returns {boolean}
 */
export function isAbortError(error) {
  if (error instanceof AppError) return error.code === ERROR_CODES.REQUEST_ABORTED;
  return typeof error === 'object' && error !== null && error.name === 'AbortError';
}
