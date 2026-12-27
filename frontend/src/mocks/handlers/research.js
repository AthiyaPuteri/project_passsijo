import { HttpResponse, http } from 'msw';
import { findMockUserById } from '../auth/index.js';
import { countCitations } from '../communityState.js';
import { MOCK_NOW } from '../data/index.js';
import { DOCUMENT_TYPES } from '../../utils/researchContract.js';
import { apiPath, errorResponse, fieldIssue, jsonResponse, nextRequestId, notFound, parseId, readPagination, validationError } from '../http.js';
import { downloadResearchFor, getResearchFor, getResearchVersionFor, listMostCitedFor, listResearchFor } from '../researchState.js';
import { withScenario } from '../scenarios.js';
import { authenticateBearer } from './bearer.js';

/**
 * The customer RESEARCH, READ side (OpenAPI Research, backend/docs/openapi.yaml read only; backend/src/modules/research, read only):
 *   GET /api/v1/research[?documentType&symbol&page&pageSize]                -> { data: [ResearchListItem], page, pageSize, total }, newest publication first
 *   GET /api/v1/research/most-cited[?days&limit]                              -> { days, since, asOf, data: [ResearchListItem + citations] }, most cited by community posts first
 *   GET /api/v1/research/{documentId}                                        -> 200 ResearchDocument | 404 RESEARCH_NOT_FOUND (also when the reader may not read it)
 *   GET /api/v1/research/{documentId}/versions/{versionNo}                  -> 200 ResearchVersionDetail | 404 RESEARCH_NOT_FOUND | 404 VERSION_NOT_FOUND
 *   GET /api/v1/research/{documentId}/versions/{versionNo}/download         -> 200 the PDF (attachment, no-store, X-Document-SHA256) | 404 | 409 FILE_NOT_AVAILABLE | 503 FILE_UNAVAILABLE
 * Reading only: there is no non-GET handler here (publishing is the staff console, Batch 21).
 *
 * FAIL-CLOSED, in the order of the backend's `authenticate` then validation then the service (handlers/bearer.js): no Bearer token 401 AUTH_REQUIRED; a token the mock never issued 401 TOKEN_INVALID; an expired one 401 TOKEN_EXPIRED; an ended session
 * 401 SESSION_ENDED; then the query or id is checked (400 VALIDATION_FAILED); then what THIS reader may read (researchState.js: PUBLIC, ENTITLED with a grant, INTERNAL for staff). This does NOT use the permissive fallback of the older business handlers
 * (ASUMSI A40). The role of a reader is the one of their mock user (STAFF, or anything else as a customer).
 *
 * NO EXCEPTION (Batch 20b-R, RES-02): a token the mock never issued (such as the tests' old sentinel "test-only-token") is 401 TOKEN_INVALID on EVERY route, like the real backend. A test that needs the Research reads signs in with a token the mock
 * issued (src/test/routerHelpers.jsx does it for `renderApp`). There is no bypass under any other name.
 *
 * ASUMSI: the "issue" names of a 400, the documents and who may read them are invented, as everywhere in this mock layer. The scenario domain is "research": an "empty" scenario answers an empty list and "not found" for a document.
 */
const SYMBOL = /^[A-Z0-9-]{1,12}$/; // the contract's pattern has no hyphen; the mock's stocks ("BNSA") do

function asReader(request, validate, answer) {
  const auth = authenticateBearer(request);
  if (auth.response) return auth.response;
  const invalid = validate();
  if (invalid) return invalid;
  return answer({ userId: auth.userId, role: findMockUserById(auth.userId)?.role ?? 'CUSTOMER' });
}

const documentMissing = () => notFound('RESEARCH_NOT_FOUND', 'Research document not found.');
const idIssue = (name) => validationError([fieldIssue('params', name, 'INVALID_ID', `${name} must be a positive whole number.`)]);

export const researchHandlers = [
  http.get(
    apiPath('/research'),
    withScenario('research', ({ request, empty }) => {
      const search = new URL(request.url).searchParams;
      const pagination = readPagination(search);
      const documentType = search.get('documentType');
      const symbol = search.get('symbol');
      return asReader(
        request,
        () => {
          const details = [...(pagination.details ?? [])];
          if (documentType !== null && !DOCUMENT_TYPES.includes(documentType)) details.push(fieldIssue('query', 'documentType', 'INVALID_VALUE', 'Not a document type.'));
          if (symbol !== null && !SYMBOL.test(symbol)) details.push(fieldIssue('query', 'symbol', 'INVALID_FORMAT', 'Not a stock code.'));
          return details.length > 0 ? validationError(details) : null;
        },
        async (reader) => {
          if (empty) return jsonResponse({ data: [], page: pagination.page, pageSize: pagination.pageSize, total: 0 });
          const { data, total } = await listResearchFor(reader, { documentType, symbol, page: pagination.page, pageSize: pagination.pageSize });
          return jsonResponse({ data, page: pagination.page, pageSize: pagination.pageSize, total });
        },
      );
    }),
  ),

  // before /research/:documentId, which would take "most-cited" for an id
  http.get(
    apiPath('/research/most-cited'),
    withScenario('research', ({ request, empty }) => {
      const search = new URL(request.url).searchParams;
      const days = Number(search.get('days') ?? 30);
      const limit = Number(search.get('limit') ?? 5);
      const outside = (value, max) => !Number.isInteger(value) || value < 1 || value > max;
      return asReader(
        request,
        () => {
          const details = [];
          if (outside(days, 365)) details.push(fieldIssue('query', 'days', 'INVALID_VALUE', 'days must be a whole number from 1 to 365.'));
          if (outside(limit, 20)) details.push(fieldIssue('query', 'limit', 'INVALID_VALUE', 'limit must be a whole number from 1 to 20.'));
          return details.length > 0 ? validationError(details) : null;
        },
        async (reader) => jsonResponse({
          days,
          since: new Date(Date.parse(MOCK_NOW) - days * 86_400_000).toISOString(),
          asOf: MOCK_NOW,
          data: empty ? [] : await listMostCitedFor(reader, countCitations(days), limit),
        }),
      );
    }),
  ),

  http.get(
    apiPath('/research/:documentId'),
    withScenario('research', ({ request, params, empty }) => {
      const documentId = parseId(params.documentId);
      return asReader(
        request,
        () => (documentId === null ? idIssue('documentId') : null),
        async (reader) => {
          const found = empty ? null : await getResearchFor(reader, documentId);
          return found ? jsonResponse(found) : documentMissing();
        },
      );
    }),
  ),

  http.get(
    apiPath('/research/:documentId/versions/:versionNo'),
    withScenario('research', ({ request, params, empty }) => {
      const documentId = parseId(params.documentId);
      const versionNo = parseId(params.versionNo);
      return asReader(
        request,
        () => (documentId === null ? idIssue('documentId') : versionNo === null ? idIssue('versionNo') : null),
        async (reader) => {
          const found = empty ? { document: 'missing' } : await getResearchVersionFor(reader, documentId, versionNo);
          if (found.document) return documentMissing();
          if (found.version) return notFound('VERSION_NOT_FOUND', 'Version not found.');
          return jsonResponse(found.answer);
        },
      );
    }),
  ),

  http.get(
    apiPath('/research/:documentId/versions/:versionNo/download'),
    withScenario('research', ({ request, params, empty }) => {
      const documentId = parseId(params.documentId);
      const versionNo = parseId(params.versionNo);
      return asReader(request, () => (documentId === null ? idIssue('documentId') : versionNo === null ? idIssue('versionNo') : null), async (reader) => {
        const found = empty ? { document: 'missing' } : await downloadResearchFor(reader, documentId, versionNo);
        if (found.document) return documentMissing();
        if (found.version) return notFound('VERSION_NOT_FOUND', 'Version not found.');
        if (found.file === 'unavailable') return errorResponse({ status: 409, code: 'FILE_NOT_AVAILABLE', message: 'This version has no downloadable file.' });
        if (found.file === 'broken') return errorResponse({ status: 503, code: 'FILE_UNAVAILABLE', message: 'The stored file is not available.' });
        return new HttpResponse(found.bytes, {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="${found.fileName}"`,
            'Cache-Control': 'private, no-store',
            'X-Document-SHA256': found.sha256,
            'X-Request-Id': nextRequestId(),
          },
        });
      });
    }),
  ),
];
