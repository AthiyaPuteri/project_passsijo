import { isValidId } from './identifiers.js';

/**
 * Pure helpers for the document endpoints (Batch 17b). Source of the contract: backend/docs/openapi.yaml (read only): GET /accounts/{accountId}/documents (schema Document) and
 * GET /documents/{documentId}/download. Anything the contract does not give is dropped; a field that must be there but is missing or of the wrong kind makes the whole answer
 * unreadable (TypeError), never a guess. No React, no store, no network.
 *
 * What is checked, because the screen would otherwise show or fetch the wrong thing:
 *  - every document is about the account that was asked for (an answer that lists another account's document is refused as a whole);
 *  - a document is a simulation (`isSimulated` is always true in the contract);
 *  - `downloadPath`, when present, is exactly `/api/v1/documents/{documentId}/download`: the download is always built from the id, never taken from a name or any other text;
 *  - a GENERATED document has a SHA-256 (64 hex characters) and a generation time; PENDING and FAILED do not need one.
 * Not taken on purpose: `templateVersion`, `dataCutoffAt` (no screen shows them).
 */
export const DOCUMENT_TYPES = Object.freeze(['TRADE_CONFIRMATION', 'MONTHLY_STATEMENT']);
export const DOCUMENT_STATUSES = Object.freeze(['PENDING', 'GENERATED', 'FAILED']);
const MAX_PAGE_SIZE = 100;
const SHA256 = /^[0-9a-f]{64}$/i;
const MONTH = /^2\d{3}-(0[1-9]|1[0-2])$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function fail(message) {
  throw new TypeError(`Invalid document data: ${message}`);
}

function nullableInstant(value, name) {
  if (value === null) return null;
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) fail(`${name} must be a time or null`);
  return value;
}

function periodOf(value) {
  if (value === null) return null;
  if (!isObject(value) || typeof value.month !== 'string' || !MONTH.test(value.month) || !DATE.test(String(value.start)) || !DATE.test(String(value.end))) fail('period is not a month');
  return { month: value.month, start: value.start, end: value.end };
}

/** One document of the account that was asked for (the answer of POST /accounts/{accountId}/statements too). */
export function normalizeDocument(raw, accountId) {
  if (!isObject(raw)) fail('a document must be an object');
  if (!isValidId(raw.documentId)) fail('documentId must be a positive whole number');
  if (raw.accountId !== accountId) fail('a document belongs to another account');
  if (!isValidId(raw.paperRunId)) fail('paperRunId must be a positive whole number');
  if (!DOCUMENT_TYPES.includes(raw.documentType)) fail('documentType is not one of the contract values');
  if (!DOCUMENT_STATUSES.includes(raw.status)) fail('status is not one of the contract values');
  if (raw.isSimulated !== true) fail('a document must be a simulation');
  if (!Number.isSafeInteger(raw.versionNo) || raw.versionNo < 1) fail('versionNo must be a whole number');
  if (typeof raw.createdAt !== 'string' || Number.isNaN(Date.parse(raw.createdAt))) fail('createdAt must be a time');
  const orderId = raw.orderId ?? null;
  if (orderId !== null && !isValidId(orderId)) fail('orderId must be a positive whole number or null');
  const period = periodOf(raw.period ?? null);
  if (raw.documentType === 'MONTHLY_STATEMENT' && period === null) fail('a monthly statement needs its period');
  const sha256 = raw.sha256 ?? null;
  const generatedAt = nullableInstant(raw.generatedAt ?? null, 'generatedAt');
  if (raw.status === 'GENERATED' && (typeof sha256 !== 'string' || !SHA256.test(sha256) || generatedAt === null)) fail('a generated document needs its SHA-256 and its time');
  if (sha256 !== null && (typeof sha256 !== 'string' || !SHA256.test(sha256))) fail('sha256 must be 64 hexadecimal characters or null');
  const downloadPath = raw.downloadPath ?? null;
  if (downloadPath !== null && downloadPath !== `/api/v1/documents/${raw.documentId}/download`) fail('downloadPath is not the download of this document');
  return {
    documentId: raw.documentId,
    accountId,
    paperRunId: raw.paperRunId,
    documentType: raw.documentType,
    orderId,
    period,
    versionNo: raw.versionNo,
    status: raw.status,
    sha256: sha256 === null ? null : sha256.toLowerCase(),
    createdAt: raw.createdAt,
    generatedAt,
  };
}

/**
 * @param {unknown} body the JSON of GET /accounts/{accountId}/documents
 * @param {number} accountId the account that was asked for
 * @returns {{ documents: ReturnType<typeof normalizeDocument>[], page: number, pageSize: number, total: number }}
 */
export function normalizeDocuments(body, accountId) {
  if (!isObject(body) || !Array.isArray(body.data)) fail('data must be a list');
  const { page, pageSize, total } = body;
  if (!Number.isSafeInteger(page) || page < 1) fail('page must be a whole number of at least 1');
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) fail('pageSize must be a whole number from 1 to 100');
  if (!Number.isSafeInteger(total) || total < 0) fail('total must be a whole number');
  const documents = body.data.map((raw) => normalizeDocument(raw, accountId));
  if (documents.length > pageSize) fail('a page holds more than pageSize documents');
  if (new Set(documents.map((item) => item.documentId)).size !== documents.length) fail('a document is listed twice');
  return { documents, page, pageSize, total };
}

/** `X-Document-SHA256` as text, or null when it is not 64 hexadecimal characters. */
export function readDocumentHash(value) {
  return typeof value === 'string' && SHA256.test(value.trim()) ? value.trim().toLowerCase() : null;
}
