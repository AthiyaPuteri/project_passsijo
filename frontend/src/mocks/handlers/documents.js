import { http, HttpResponse } from 'msw';
import { UNAVAILABLE_FILE_DOCUMENT_ID, findAccount } from '../data/index.js';
import { documentsNow, findDocumentNow, requestStatement } from '../documentState.js';
import { apiPath, clone, errorResponse, fieldIssue, jsonResponse, nextRequestId, notFound, paginate, parseId, readPagination, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';
import { tradingScopeOf } from './tradingScope.js';

const TYPES = ['TRADE_CONFIRMATION', 'MONTHLY_STATEMENT'];

/** A small PDF-looking file that says SIMULATED, as the contract says every page does. Fixture bytes, not a real document. */
const SAMPLE_PDF = '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n% BIONS SIMULATED sample document (mock)\ntrailer << /Root 1 0 R >>\n%%EOF\n';

/**
 * Documents (OpenAPI Documents, backend/docs/openapi.yaml read only):
 *   GET /api/v1/accounts/{accountId}/documents[?documentType&paperRunId&page&pageSize] -> { data: [Document], page, pageSize, total }; 404 ACCOUNT_NOT_FOUND
 *   GET /api/v1/documents/{documentId}/download -> the PDF (application/pdf, Content-Disposition attachment, X-Document-SHA256, Cache-Control: private, no-store);
 *        404 DOCUMENT_NOT_FOUND; 409 DOCUMENT_NOT_READY (PENDING or FAILED); 503 DOCUMENT_FILE_UNAVAILABLE
 *   POST /api/v1/accounts/{accountId}/statements { month, paperRunId } -> 202 the new statement, PENDING | 200 it is there already | 409 PERIOD_NOT_FINISHED | PERIOD_OUTSIDE_RUN (mocks/documentState.js), on an account
 *        the caller owns (handlers/tradingScope.js)
 * The PDF is a fixture; the real server checks the stored file against its SHA-256.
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
      const rows = empty ? [] : documentsNow().filter((item) => item.accountId === accountId && (type === null || item.documentType === type) && (runId === null || item.paperRunId === runId));
      return jsonResponse(paginate(clone(rows), pagination));
    }),
  ),

  http.post(
    apiPath('/accounts/:accountId/statements'),
    withScenario('documents', async ({ params, request }) => {
      const accountId = parseId(params.accountId);
      const body = await request.json().catch(() => null);
      if (typeof body?.month !== 'string' || !/^2\d{3}-(0[1-9]|1[0-2])$/.test(body.month)) return validationError([fieldIssue('body', 'month', 'INVALID_VALUE', 'month must be a month such as 2026-11.')]);
      const scope = tradingScopeOf(request);
      if (accountId === null || !scope.ownsAccount(accountId)) return notFound('ACCOUNT_NOT_FOUND', 'The account was not found.');
      const run = scope.run(accountId, body.paperRunId ?? null);
      if (!run) return notFound('RUN_NOT_FOUND', 'This account has no such run.');
      const result = requestStatement({ accountId, run, month: body.month });
      if (result.problem) return errorResponse({ status: 409, code: result.problem, message: 'There is no statement for this month.' });
      return jsonResponse(result.document, { status: result.created ? 202 : 200, headers: result.created ? { Location: `/api/v1/documents/${result.document.documentId}` } : {} });
    }),
  ),

  http.get(
    apiPath('/documents/:documentId/download'),
    withScenario('documents', ({ params }) => {
      const documentId = parseId(params.documentId);
      if (documentId === null) return validationError([fieldIssue('params', 'documentId', 'INVALID_ID', 'documentId must be a positive whole number.')]);
      const found = findDocumentNow(documentId);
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
