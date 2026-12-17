import { http, HttpResponse } from 'msw';
import { UNAVAILABLE_FILE_DOCUMENT_ID, documents, findDocument, findAccount } from '../data/index.js';
import { apiPath, clone, errorResponse, fieldIssue, jsonResponse, nextRequestId, notFound, paginate, parseId, readPagination, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';

const TYPES = ['TRADE_CONFIRMATION', 'MONTHLY_STATEMENT'];

/** A small PDF-looking file that says SIMULATED, as the contract says every page does. Fixture bytes, not a real document. */
const SAMPLE_PDF = '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n% BIONS SIMULATED sample document (mock)\ntrailer << /Root 1 0 R >>\n%%EOF\n';

/**
 * Documents (OpenAPI Documents, backend/docs/openapi.yaml read only). Reading only:
 *   GET /api/v1/accounts/{accountId}/documents[?documentType&paperRunId&page&pageSize] -> { data: [Document], page, pageSize, total }; 404 ACCOUNT_NOT_FOUND
 *   GET /api/v1/documents/{documentId}/download -> the PDF (application/pdf, Content-Disposition attachment, X-Document-SHA256, Cache-Control: private, no-store);
 *        404 DOCUMENT_NOT_FOUND; 409 DOCUMENT_NOT_READY (PENDING or FAILED); 503 DOCUMENT_FILE_UNAVAILABLE
 * `POST /accounts/{id}/statements` is NOT mocked (monthly statement requests are deferred). The PDF is a fixture; the real server checks the stored file against its SHA-256.
 */
export const documentHandlers = [
  http.get(
    apiPath('/accounts/:accountId/documents'),
    withScenario('documents', ({ params, request, empty }) => {
      const accountId = parseId(params.accountId);
      if (accountId === null) return validationError([fieldIssue('params', 'accountId', 'INVALID_ID', 'accountId must be a positive whole number.')]);
      const search = new URL(request.url).searchParams;
      const type = search.get('documentType');
      if (type !== null && !TYPES.includes(type)) return validationError([fieldIssue('query', 'documentType', 'INVALID_VALUE', 'documentType is not one of the contract values.')]);
      const rawRun = search.get('paperRunId');
      const runId = rawRun === null ? null : parseId(rawRun);
      if (rawRun !== null && runId === null) return validationError([fieldIssue('query', 'paperRunId', 'INVALID_ID', 'paperRunId must be a positive whole number.')]);
      const pagination = readPagination(search);
      if (pagination.details) return validationError(pagination.details);
      if (!findAccount(accountId)) return notFound('ACCOUNT_NOT_FOUND', 'The account was not found.');
      const rows = empty ? [] : documents.filter((item) => item.accountId === accountId && (type === null || item.documentType === type) && (runId === null || item.paperRunId === runId));
      return jsonResponse(paginate(clone(rows), pagination));
    }),
  ),

  http.get(
    apiPath('/documents/:documentId/download'),
    withScenario('documents', ({ params }) => {
      const documentId = parseId(params.documentId);
      if (documentId === null) return validationError([fieldIssue('params', 'documentId', 'INVALID_ID', 'documentId must be a positive whole number.')]);
      const found = findDocument(documentId);
      if (!found) return notFound('DOCUMENT_NOT_FOUND', 'The document was not found.');
      if (found.status !== 'GENERATED') return errorResponse({ status: 409, code: 'DOCUMENT_NOT_READY', message: 'The document is not ready yet.' });
      if (found.documentId === UNAVAILABLE_FILE_DOCUMENT_ID) return errorResponse({ status: 503, code: 'DOCUMENT_FILE_UNAVAILABLE', message: 'The file is not available.' });
      return new HttpResponse(SAMPLE_PDF, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="BIONS-SIM-document-${found.documentId}-v${found.versionNo}.pdf"`,
          'X-Document-SHA256': found.sha256,
          'Cache-Control': 'private, no-store',
          'X-Request-Id': nextRequestId(),
        },
      });
    }),
  ),
];
