import { HttpResponse } from 'msw';
import { parseRouteId } from '../utils/identifiers.js';

/**
 * Small helpers shared by the handlers: URL patterns, the response envelopes of the contract
 * (backend/docs/openapi.yaml) and strict query parsing.
 */

/**
 * "*" matches any origin, so the same handlers work for a relative base ("/api/v1") and for an absolute one
 * ("http://localhost:3000/api/v1"), in the browser and in tests.
 * The mock layer serves the documented path /api/v1; a different configured base path is not mocked and its
 * requests fail loudly as "unhandled" instead of going to a real backend.
 */
export const API_PATH_PREFIX = '/api/v1';
export const apiPath = (path) => `*${API_PATH_PREFIX}${path}`;

let requestCounter = 0;

/** A fictional, readable request id. Every response of the contract carries X-Request-Id. */
export function nextRequestId() {
  requestCounter += 1;
  return `mock-req-${String(requestCounter).padStart(6, '0')}`;
}

export function resetRequestIds() {
  requestCounter = 0;
}

/** The dataset is frozen; handlers hand out mutable copies. */
export const clone = (value) => structuredClone(value);

/** A JSON success response with the X-Request-Id header. */
export function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return HttpResponse.json(body, { status, headers: { 'X-Request-Id': nextRequestId(), ...headers } });
}

/**
 * The error envelope of the contract: { error: { code, message, details, requestId } }.
 * The request id in the body is the one in the X-Request-Id header. Retry-After is sent only when given.
 */
export function errorResponse({ status, code, message, details = [], retryAfterSeconds = null }) {
  const requestId = nextRequestId();
  const headers = { 'X-Request-Id': requestId };
  if (retryAfterSeconds !== null && retryAfterSeconds !== undefined) headers['Retry-After'] = String(retryAfterSeconds);
  return HttpResponse.json({ error: { code, message, details, requestId } }, { status, headers });
}

/** 400 VALIDATION_FAILED. Detail items are { location, field, issue, message } (OpenAPI schema Error). */
export function validationError(details) {
  return errorResponse({ status: 400, code: 'VALIDATION_FAILED', message: 'Please check the highlighted fields.', details });
}

export function notFound(code, message) {
  return errorResponse({ status: 404, code, message });
}

export function fieldIssue(location, field, issue, message) {
  return { location, field, issue, message };
}

/** A path id as a positive integer, or null. */
export const parseId = parseRouteId;

/**
 * Read page and pageSize (defaults 1 and 20, pageSize at most 100: the Page and PageSize parameters of the contract).
 * @returns {{ page: number, pageSize: number } | { details: object[] }}
 */
export function readPagination(searchParams) {
  const details = [];
  const read = (name, fallback, max) => {
    const raw = searchParams.get(name);
    if (raw === null) return fallback;
    const value = /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : null;
    if (value === null || (max && value > max)) {
      // ASUMSI: the issue code names are invented; the contract only fixes the detail shape.
      details.push(fieldIssue('query', name, 'INVALID_VALUE', max ? `${name} must be a whole number from 1 to ${max}.` : `${name} must be a whole number of at least 1.`));
      return fallback;
    }
    return value;
  };
  const page = read('page', 1, null);
  const pageSize = read('pageSize', 20, 100);
  return details.length > 0 ? { details } : { page, pageSize };
}

export function paginate(items, { page, pageSize }) {
  const start = (page - 1) * pageSize;
  return { data: items.slice(start, start + pageSize), page, pageSize, total: items.length };
}
