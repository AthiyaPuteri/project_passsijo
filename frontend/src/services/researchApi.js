import { AppError, ERROR_CODES } from './appError.js';
import { isValidId } from '../utils/identifiers.js';
import { DOCUMENT_TYPES, MAX_RESEARCH_PAGE_SIZE, normalizeMostCited, normalizeResearchDocument, normalizeResearchPage, normalizeResearchVersionAnswer } from '../utils/researchContract.js';
import { isResearchSymbol } from '../utils/researchFilters.js';

/**
 * Domain service of the customer RESEARCH, READ side only (Batch 20b; OpenAPI Research, backend/docs/openapi.yaml read only), on the read transport:
 *
 *   listResearch      GET /research?[documentType][&symbol]&page&pageSize                 one page, newest publication first. The contract has NO search or sort, and none is sent.
 *   listMostCited     GET /research/most-cited                                             the five documents that community posts of the last 30 days link to most (the server's defaults)
 *   getDocument       GET /research/{documentId}                                           the document, its current version with authors, and every readable version (newest first)
 *   getVersion        GET /research/{documentId}/versions/{versionNo}                      one readable version with its authors
 *   downloadVersion   GET /research/{documentId}/versions/{versionNo}/download             the PDF of a version, as a Blob, built from the two numbers only
 *
 * Nothing here writes: the transport it receives offers `get` only (publishing is the staff console, Batch 21). The input is checked BEFORE anything is sent. An answer that is not what the contract promises is INVALID_RESPONSE; so is an
 * answer about another page, document or version than the one asked for. A document the customer may not read answers 404 RESEARCH_NOT_FOUND exactly like one that does not exist (the server's rule; nothing here tells them apart).
 *
 * THE PDF. The token stays in the transport: no URL with a token, nothing is read from or written to storage, nothing is cached. The file is accepted only as `application/pdf`, a non-empty Blob that starts with `%PDF-`. Integrity: the contract
 * says the SERVER sends only a CLEAN file whose bytes still match the SHA-256 it keeps, and gives that hash in the version (`sha256`) and in the header `X-Document-SHA256`. This service checks (1) that the header equals the hash of the version,
 * and (2) when the browser can (SubtleCrypto and Blob.arrayBuffer), that the SHA-256 of the received bytes equals it. When the bytes can not be hashed here the check is skipped, and that is the documented boundary: the server's own check is then the only one.
 * A download is never retried by this service, and a failure of authorisation is not turned into a second try.
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown, status: number, headers: Headers }> }} transport the read transport (services/readTransport.js)
 */
export function createResearchApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createResearchApi needs a read transport.');
  const invalid = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
  const unreadable = (message, cause) => new AppError(message, { code: ERROR_CODES.INVALID_RESPONSE, cause });
  const idOk = (value) => isValidId(value);

  async function read(path, normalize, { signal, query } = {}) {
    const { data } = await transport.get(path, { signal, query });
    try {
      return normalize(data);
    } catch (cause) {
      throw unreadable('The answer could not be read.', cause);
    }
  }

  return Object.freeze({
    /** @returns {Promise<ReturnType<typeof normalizeResearchPage>>} */
    listResearch({ documentType = null, symbol = null, page = 1, pageSize = 10, signal } = {}) {
      if (!Number.isSafeInteger(page) || page < 1) return Promise.reject(invalid('page must be a whole number of at least 1.'));
      if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_RESEARCH_PAGE_SIZE) return Promise.reject(invalid('pageSize must be a whole number from 1 to 100.'));
      if (documentType !== null && !DOCUMENT_TYPES.includes(documentType)) return Promise.reject(invalid('documentType is not one of the contract values.'));
      if (symbol !== null && !isResearchSymbol(symbol)) return Promise.reject(invalid('symbol is not a stock code.'));
      const query = { page, pageSize };
      if (documentType !== null) query.documentType = documentType;
      if (symbol !== null) query.symbol = symbol;
      return read('/research', (body) => {
        const answer = normalizeResearchPage(body);
        if (answer.page !== page) throw new TypeError('The answer is about another page.');
        for (const item of answer.items) {
          if (documentType !== null && item.documentType !== documentType) throw new TypeError('The list holds a document of another type.');
          if (symbol !== null && !item.symbols.includes(symbol)) throw new TypeError('The list holds a document that does not name the stock.');
        }
        return answer;
      }, { signal, query });
    },

    /** @returns {Promise<ReturnType<typeof normalizeMostCited>>} */
    listMostCited: ({ signal } = {}) => read('/research/most-cited', normalizeMostCited, { signal }),

    /** @returns {Promise<ReturnType<typeof normalizeResearchDocument>>} */
    getDocument({ documentId, signal } = {}) {
      if (!idOk(documentId)) return Promise.reject(invalid('documentId must be a positive whole number.'));
      return read(`/research/${documentId}`, (body) => {
        const document = normalizeResearchDocument(body);
        if (document.documentId !== documentId) throw new TypeError('The answer is about another document.');
        return document;
      }, { signal });
    },

    /** @returns {Promise<ReturnType<typeof normalizeResearchVersionAnswer>>} */
    getVersion({ documentId, versionNo, signal } = {}) {
      if (!idOk(documentId)) return Promise.reject(invalid('documentId must be a positive whole number.'));
      if (!idOk(versionNo)) return Promise.reject(invalid('versionNo must be a positive whole number.'));
      return read(`/research/${documentId}/versions/${versionNo}`, (body) => {
        const version = normalizeResearchVersionAnswer(body);
        if (version.documentId !== documentId || version.versionNo !== versionNo) throw new TypeError('The answer is about another version.');
        return version;
      }, { signal });
    },

    /**
     * @param {{ documentId: number, versionNo: number, expectedSha256?: string | null, signal?: AbortSignal }} input `expectedSha256`: the hash of the version, from the document
     * @returns {Promise<{ data: Blob, headers: Headers, status: number, requestId: string | null }>} the result of the HTTP client once it passed the checks above
     */
    async downloadVersion({ documentId, versionNo, expectedSha256 = null, signal } = {}) {
      if (!idOk(documentId)) throw invalid('documentId must be a positive whole number.');
      if (!idOk(versionNo)) throw invalid('versionNo must be a positive whole number.');
      const result = await transport.get(`/research/${documentId}/versions/${versionNo}/download`, { signal, parseAs: 'blob' });
      const type = String(result.headers?.get?.('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
      if (result.status !== 200 || type !== 'application/pdf') throw unreadable('The server did not answer with a PDF.');
      const blob = result.data;
      if (Object.prototype.toString.call(blob) !== '[object Blob]' || !(blob.size > 0)) throw unreadable('The file is empty or is not a file.');
      const served = String(result.headers?.get?.('X-Document-SHA256') ?? '').trim().toLowerCase();
      const hash = expectedSha256 === null ? null : String(expectedSha256).toLowerCase();
      if (served !== '' && !/^[0-9a-f]{64}$/.test(served)) throw unreadable('The hash the server named is not a SHA-256.');
      if (hash !== null && served !== '' && served !== hash) throw unreadable('The file is not the version the document described.');
      const bytes = await Promise.resolve().then(() => blob.arrayBuffer()).catch(() => null); // a Blob this browser can not read: the server's own check stays the only one (documented boundary)
      if (bytes !== null) {
        if (new TextDecoder().decode(new Uint8Array(bytes, 0, Math.min(5, bytes.byteLength))) !== '%PDF-') throw unreadable('The file is not a PDF.');
        const subtle = globalThis.crypto?.subtle;
        const want = hash ?? (served === '' ? null : served);
        if (subtle && want !== null) {
          const digest = [...new Uint8Array(await subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
          if (digest !== want) throw unreadable('The file does not match its SHA-256.');
        }
      }
      return result;
    },
  });
}
