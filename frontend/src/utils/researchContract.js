import { isValidId } from './identifiers.js';

/**
 * Pure helpers for the customer RESEARCH reads (Batch 20b). Source of the contract: backend/docs/openapi.yaml (read only): schemas ResearchListItem, ResearchDocument, ResearchVersion, ResearchVersionDetail,
 * ResearchAuthor, and GET /research, /research/{documentId}, /research/{documentId}/versions/{versionNo}, .../download. Backend code (read only, research.service.js) gave the readers' views.
 * Anything the contract does not give is dropped; a field that must be there but is missing or of the wrong kind makes the whole answer unreadable (TypeError), never a guess.
 * Text is kept as text (React escapes it; nothing is parsed as HTML).
 *
 * What the contract does NOT have, and so this module does not invent: an article text, a summary, a note per version, a change log. A document is METADATA plus a PDF (decision D-R1, D-R2).
 * TRADING IDEAS (`tradingIdeas` of a version) are deliberately dropped here (decision D-R3: no investment-recommendation UI in Batch 20b); they are only checked to be a list.
 * `canonicalUrl` is dropped too: no link is built from a text a publisher typed. No React, no store, no network.
 */
export const DOCUMENT_TYPES = Object.freeze(['TRADING_IDEA', 'MARKET_BRIEF', 'COMPANY', 'SECTOR', 'DISCLOSURE', 'EDUCATION']);
export const ACCESS_CLASSES = Object.freeze(['PUBLIC', 'ENTITLED', 'INTERNAL']);
export const VERSION_STATUSES = Object.freeze(['PUBLISHED', 'SUPERSEDED']);
export const AUTHOR_TYPES = Object.freeze(['INTERNAL_ANALYST', 'EXTERNAL_ANALYST', 'EDITORIAL']);
export const AUTHOR_ROLES = Object.freeze(['LEAD', 'CO_AUTHOR', 'REVIEWER']);
export const MAX_RESEARCH_PAGE_SIZE = 100;
const MAX_TITLE = 400;
const MAX_NAME = 200;
const MAX_DISCLOSURE = 2000;
const MAX_VERSIONS = 200;
const MAX_AUTHORS = 20;
const MAX_SYMBOLS = 20;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const SHA256 = /^[0-9a-f]{64}$/;

function fail(message) {
  throw new TypeError(`Invalid research data: ${message}`);
}

function text(value, name, max) {
  if (typeof value !== 'string' || value === '' || value.length > max) fail(`${name} must be text`);
  return value;
}

const optionalText = (value, name, max) => (value === null || value === undefined ? null : text(value, name, max));

function instant(value, name) {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) fail(`${name} must be a time`);
  return value;
}

function oneOf(value, list, name) {
  if (!list.includes(value)) fail(`${name} is not one of the contract values`);
  return value;
}

function symbolsOf(value) {
  if (!Array.isArray(value) || value.length > MAX_SYMBOLS) fail('symbols must be a list');
  const symbols = value.map((symbol) => text(symbol, 'a symbol', 12));
  if (new Set(symbols).size !== symbols.length) fail('a symbol is listed twice');
  return symbols;
}

/** One ResearchVersion (a reader's view). `sha256` may be null. */
export function normalizeResearchVersion(raw) {
  if (!isObject(raw)) fail('a version must be an object');
  if (!isValidId(raw.versionNo)) fail('versionNo must be a positive whole number');
  const file = raw.file;
  if (!isObject(file) || typeof file.available !== 'boolean') fail('file must say whether it is available');
  if (file.sizeBytes !== null && file.sizeBytes !== undefined && !(Number.isSafeInteger(file.sizeBytes) && file.sizeBytes >= 0)) fail('file size must be a whole number or null');
  let sha256 = null;
  if (raw.sha256 !== null && raw.sha256 !== undefined) {
    if (typeof raw.sha256 !== 'string' || !SHA256.test(raw.sha256.toLowerCase())) fail('sha256 must be 64 hex digits or null');
    sha256 = raw.sha256.toLowerCase();
  }
  return {
    versionNo: raw.versionNo,
    status: oneOf(raw.status, VERSION_STATUSES, 'status'),
    publishedAt: instant(raw.publishedAt, 'publishedAt'),
    reportingPeriod: optionalText(raw.reportingPeriod, 'reportingPeriod', 100),
    sha256,
    file: { available: file.available, sizeBytes: file.sizeBytes ?? null },
  };
}

function normalizeAuthor(raw) {
  if (!isObject(raw)) fail('an author must be an object');
  return {
    authorId: isValidId(raw.authorId) ? raw.authorId : fail('authorId must be a positive whole number'),
    displayName: text(raw.displayName, 'displayName', MAX_NAME),
    organization: optionalText(raw.organization, 'organization', MAX_NAME),
    authorType: oneOf(raw.authorType, AUTHOR_TYPES, 'authorType'),
    role: oneOf(raw.role, AUTHOR_ROLES, 'role'),
    conflictDisclosure: optionalText(raw.conflictDisclosure, 'conflictDisclosure', MAX_DISCLOSURE),
  };
}

/** A version with its authors (a single-version view). `tradingIdeas` is checked to be a list and dropped (D-R3). */
export function normalizeResearchVersionDetail(raw) {
  const version = normalizeResearchVersion(raw);
  if (!Array.isArray(raw.authors) || raw.authors.length > MAX_AUTHORS) fail('authors must be a list');
  if (raw.tradingIdeas !== undefined && !Array.isArray(raw.tradingIdeas)) fail('tradingIdeas must be a list');
  const authors = raw.authors.map(normalizeAuthor);
  if (new Set(authors.map((author) => author.authorId)).size !== authors.length) fail('an author is listed twice');
  return { ...version, authors };
}

function documentFields(raw) {
  if (!isObject(raw)) fail('a document must be an object');
  if (!isValidId(raw.documentId)) fail('documentId must be a positive whole number');
  return {
    documentId: raw.documentId,
    title: text(raw.title, 'title', MAX_TITLE),
    publisher: text(raw.publisher, 'publisher', MAX_NAME),
    documentType: oneOf(raw.documentType, DOCUMENT_TYPES, 'documentType'),
    accessClass: oneOf(raw.accessClass, ACCESS_CLASSES, 'accessClass'),
    symbols: symbolsOf(raw.symbols),
  };
}

/** One ResearchListItem. `currentVersion` may be null. */
export function normalizeResearchListItem(raw) {
  const fields = documentFields(raw);
  return { ...fields, currentVersion: raw.currentVersion === null || raw.currentVersion === undefined ? null : normalizeResearchVersion(raw.currentVersion) };
}

/**
 * @param {unknown} body the JSON of GET /research
 * @returns {{ items: ReturnType<typeof normalizeResearchListItem>[], page: number, pageSize: number, total: number }}
 */
export function normalizeResearchPage(body) {
  if (!isObject(body) || !Array.isArray(body.data)) fail('data must be a list');
  const { page, pageSize, total } = body;
  if (!Number.isSafeInteger(page) || page < 1) fail('page must be a whole number of at least 1');
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_RESEARCH_PAGE_SIZE) fail('pageSize must be a whole number from 1 to 100');
  if (!Number.isSafeInteger(total) || total < 0) fail('total must be a whole number');
  const items = body.data.map(normalizeResearchListItem);
  if (items.length > pageSize) fail('a page holds more than pageSize documents');
  if (new Set(items.map((item) => item.documentId)).size !== items.length) fail('a document is listed twice');
  return { items, page, pageSize, total };
}

/** GET /research/most-cited: what community posts of the last `days` days link to, most linked first. */
export function normalizeMostCited(body) {
  if (!isObject(body) || !Array.isArray(body.data)) fail('data must be a list');
  if (!Number.isSafeInteger(body.days) || body.days < 1) fail('days must be a whole number of at least 1');
  const items = body.data.map((raw) => ({
    ...normalizeResearchListItem(raw),
    citations: Number.isSafeInteger(raw.citations) && raw.citations > 0 ? raw.citations : fail('citations must be a whole number of at least 1'),
  }));
  if (new Set(items.map((item) => item.documentId)).size !== items.length) fail('a document is listed twice');
  return { days: body.days, items };
}

/** The ResearchDocument of GET /research/{documentId}: `versions` newest first, the current one (or null) with its authors. */
export function normalizeResearchDocument(raw) {
  const fields = documentFields(raw);
  const licenseReference = optionalText(raw.licenseReference, 'licenseReference', MAX_NAME);
  if (!Array.isArray(raw.versions) || raw.versions.length > MAX_VERSIONS) fail('versions must be a list');
  const versions = raw.versions.map(normalizeResearchVersion);
  if (new Set(versions.map((version) => version.versionNo)).size !== versions.length) fail('a version is listed twice');
  const currentVersion = raw.currentVersion === null || raw.currentVersion === undefined ? null : normalizeResearchVersionDetail(raw.currentVersion);
  if (currentVersion !== null && !versions.some((version) => version.versionNo === currentVersion.versionNo)) fail('the current version is not in the list of versions');
  return { ...fields, licenseReference, currentVersion, versions };
}

/** GET /research/{documentId}/versions/{versionNo}: the version, its authors, and the document id it belongs to. */
export function normalizeResearchVersionAnswer(raw) {
  if (!isObject(raw) || !isValidId(raw.documentId)) fail('a version answer names its document');
  return { documentId: raw.documentId, ...normalizeResearchVersionDetail(raw) };
}
