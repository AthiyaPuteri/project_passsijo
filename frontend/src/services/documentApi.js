import { AppError, ERROR_CODES } from './appError.js';
import { normalizeDocuments, readDocumentHash } from '../utils/documentContract.js';
import { isValidId } from '../utils/identifiers.js';

/**
 * Domain service of the documents (Batch 17b; OpenAPI `GET /accounts/{accountId}/documents` and `GET /documents/{documentId}/download`), on the read transport: it can not write, and it
 * is the only way the app fetches a document. `POST /accounts/{id}/statements` (asking for a statement) is a write: services/accountWriteApi.js.
 *
 *   listDocuments   the documents of ONE account, newest first, optionally of one type and run, one page (server paging)
 *   downloadDocument the PDF of ONE document, as a Blob, built from the document ID only (never from a name or a path someone gave)
 *
 * The download is checked before the app hands it to the browser: a success status with a body that is not a PDF (an HTML page from a proxy, an empty body, text) is INVALID_RESPONSE,
 * not a file. A PDF must say `Content-Type: application/pdf`, be a Blob that is not empty, start with `%PDF-` (when the Blob can be read), and, when the server named a SHA-256 in
 * `X-Document-SHA256` and the list gave one, both must be the same value. The contract says the server itself checks the stored file against that hash before sending it; this is a
 * second, cheap check of the metadata, not a re-computation of the hash of the bytes. The auth token stays in the transport: nothing here reads or puts it anywhere.
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown, status: number, headers: Headers }> }} transport the read transport (services/readTransport.js)
 */
export function createDocumentApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createDocumentApi needs a read transport.');

  const unreadable = (message, cause) => new AppError(message, { code: ERROR_CODES.INVALID_RESPONSE, cause });

  return Object.freeze({
    /** @returns {Promise<ReturnType<typeof normalizeDocuments>>} */
    async listDocuments({ accountId, documentType, paperRunId, page, pageSize, signal } = {}) {
      if (!isValidId(accountId)) throw new AppError('The account is not valid.', { code: ERROR_CODES.INVALID_REQUEST });
      const query = { page, pageSize };
      if (documentType !== undefined && documentType !== null) query.documentType = documentType;
      if (paperRunId !== undefined && paperRunId !== null) query.paperRunId = paperRunId;
      const { data } = await transport.get(`/accounts/${accountId}/documents`, { signal, query });
      try {
        const answer = normalizeDocuments(data, accountId);
        if (answer.page !== page) throw new TypeError('The answer is about another page.');
        return answer;
      } catch (cause) {
        throw unreadable('The answer could not be read.', cause);
      }
    },

    /**
     * @param {object} input
     * @param {number} input.documentId
     * @param {string | null} [input.expectedSha256] the hash the list gave for this document
     * @returns {Promise<{ data: Blob, headers: Headers, status: number, requestId: string | null }>} the result of the HTTP client, once it has passed the checks above
     */
    async downloadDocument({ documentId, expectedSha256 = null, signal } = {}) {
      if (!isValidId(documentId)) throw new AppError('The document is not valid.', { code: ERROR_CODES.INVALID_REQUEST });
      const result = await transport.get(`/documents/${documentId}/download`, { signal, parseAs: 'blob' });
      const type = String(result.headers?.get?.('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
      if (result.status !== 200 || type !== 'application/pdf') throw unreadable('The server did not answer with a PDF.');
      const blob = result.data;
      // a Blob by its own tag, not by `instanceof` (a Blob of another realm, as in a test environment, is still a Blob)
      if (Object.prototype.toString.call(blob) !== '[object Blob]' || !(blob.size > 0)) throw unreadable('The file is empty or is not a file.');
      const served = readDocumentHash(result.headers?.get?.('X-Document-SHA256'));
      if (expectedSha256 !== null && served !== null && served !== expectedSha256) throw unreadable('The file is not the one the list described.');
      try {
        const head = await blob.slice(0, 5).text();
        if (head !== '%PDF-') throw new TypeError('not a PDF');
      } catch (cause) {
        if (cause instanceof TypeError && cause.message === 'not a PDF') throw unreadable('The file is not a PDF.', cause);
        // a Blob that can not be read in this browser is not a reason to refuse a file the server and its headers describe as a PDF
      }
      return result;
    },
  });
}
