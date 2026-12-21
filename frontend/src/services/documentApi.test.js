// @vitest-environment node
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { server } from '../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { setupMockServer } from '../test/mockServer.js';
import { AppError, ERROR_CODES } from './appError.js';
import { createAuthTransport } from './authTransport.js';
import { readAuthSnapshot } from './authTransportSetup.js';
import { createDocumentApi } from './documentApi.js';
import { createHttpClient } from './httpClient.js';

/** The document service on the REAL HTTP client and auth transport against the mock API (MSW). The mock follows the OpenAPI; the odd answers below are TEST MECHANISMS made with server.use(). */
setupMockServer();

beforeEach(() => {
  resetAuthStoreForTests();
  useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: 'token-docs' }));
});
afterEach(() => resetAuthStoreForTests());

const api = () => {
  const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1' }), getAuth: readAuthSnapshot });
  return createDocumentApi({ get: (path, options = {}) => transport.get(path, { ...options, auth: 'bearer' }) });
};
const settle = (promise) => promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
const PDF = '%PDF-1.4\n%%EOF\n';
const HASH = 'a'.repeat(64);
const pdfResponse = (over = {}) => new HttpResponse(over.body ?? PDF, { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="x.pdf"', 'X-Document-SHA256': HASH, ...(over.headers ?? {}) } });

describe('listDocuments', () => {
  it('reads one page of the account\'s documents, newest first, with the filters the contract has', async () => {
    const all = await api().listDocuments({ accountId: 1, page: 1, pageSize: 10 });
    expect(all.total).toBe(6);
    expect(all.documents.map((d) => d.documentId)).toEqual([5, 4, 6, 2, 3, 1]);
    const statements = await api().listDocuments({ accountId: 1, documentType: 'MONTHLY_STATEMENT', page: 1, pageSize: 10 });
    expect(statements.documents.map((d) => d.documentType)).toEqual(['MONTHLY_STATEMENT']);
    const run2 = await api().listDocuments({ accountId: 1, paperRunId: 2, page: 1, pageSize: 10 });
    expect(run2.documents.map((d) => d.paperRunId)).toEqual([2, 2]);
    const second = await api().listDocuments({ accountId: 1, page: 2, pageSize: 4 });
    expect(second.documents.map((d) => d.documentId)).toEqual([3, 1]);
  });

  it('refuses an answer that lists another account\'s document, an unreadable body and another page: INVALID_RESPONSE, nothing is returned', async () => {
    const doc = (over = {}) => ({ documentId: 9, accountId: 1, paperRunId: 2, documentType: 'TRADE_CONFIRMATION', orderId: 3, period: null, versionNo: 1, templateVersion: 'x', dataCutoffAt: '2026-12-01T00:00:00Z', status: 'PENDING', sha256: null, isSimulated: true, createdAt: '2026-12-01T00:00:00Z', generatedAt: null, downloadPath: null, ...over });
    for (const body of [
      { data: [doc({ accountId: 2 })], page: 1, pageSize: 10, total: 1 },
      { data: [doc({ isSimulated: false })], page: 1, pageSize: 10, total: 1 },
      { data: [doc()], page: 3, pageSize: 10, total: 1 },
      { data: 'x', page: 1, pageSize: 10, total: 1 },
    ]) {
      server.use(http.get('*/api/v1/accounts/:id/documents', () => HttpResponse.json(body)));
      const result = await settle(api().listDocuments({ accountId: 1, page: 1, pageSize: 10 }));
      expect(result.error.code).toBe(ERROR_CODES.INVALID_RESPONSE);
    }
  });

  it('an account that is not the user\'s is the 404 of the contract (ACCOUNT_NOT_FOUND), and a bad account id sends nothing', async () => {
    const missing = await settle(api().listDocuments({ accountId: 99, page: 1, pageSize: 10 }));
    expect([missing.error.status, missing.error.code]).toEqual([404, 'ACCOUNT_NOT_FOUND']);
    const bad = await settle(api().listDocuments({ accountId: '1/../x', page: 1, pageSize: 10 }));
    expect(bad.error.code).toBe(ERROR_CODES.INVALID_REQUEST);
  });
});

describe('downloadDocument', () => {
  it('returns the PDF of a GENERATED document, with the Bearer token, built from the id only', async () => {
    let seen;
    server.use(http.get('*/api/v1/documents/:id/download', ({ request, params }) => {
      seen = { auth: request.headers.get('Authorization'), id: params.id };
      return pdfResponse();
    }));
    const result = await api().downloadDocument({ documentId: 4, expectedSha256: HASH });
    expect(seen).toEqual({ auth: 'Bearer token-docs', id: '4' });
    expect(await result.data.text()).toBe(PDF);
  });

  it('the mock\'s own download works and carries the hash the list gave', async () => {
    const listed = (await api().listDocuments({ accountId: 1, page: 1, pageSize: 10 })).documents.find((d) => d.documentId === 4);
    const result = await api().downloadDocument({ documentId: 4, expectedSha256: listed.sha256 });
    expect(result.headers.get('Content-Type')).toBe('application/pdf');
  });

  it.each([
    ['HTML with a success status', () => new HttpResponse('<html>login</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })],
    ['JSON with a success status', () => HttpResponse.json({ ok: true })],
    ['an empty body', () => new HttpResponse('', { status: 200, headers: { 'Content-Type': 'application/pdf' } })],
    ['a body that is not a PDF though it says so', () => new HttpResponse('not a pdf at all', { status: 200, headers: { 'Content-Type': 'application/pdf' } })],
    ['a PDF whose hash is not the one of the list', () => pdfResponse({ headers: { 'X-Document-SHA256': 'b'.repeat(64) } })],
  ])('%s is INVALID_RESPONSE and is never handed to the browser', async (_name, respond) => {
    server.use(http.get('*/api/v1/documents/:id/download', respond));
    const result = await settle(api().downloadDocument({ documentId: 4, expectedSha256: HASH }));
    expect(result.error).toBeInstanceOf(AppError);
    expect(result.error.code).toBe(ERROR_CODES.INVALID_RESPONSE);
  });

  it.each([[404, 'DOCUMENT_NOT_FOUND', 999], [409, 'DOCUMENT_NOT_READY', 5], [503, 'DOCUMENT_FILE_UNAVAILABLE', 2]])('%i %s keeps its own code (mock documents)', async (status, code, documentId) => {
    const result = await settle(api().downloadDocument({ documentId }));
    expect([result.error.status, result.error.code]).toEqual([status, code]);
  });

  it('a document id that is not a positive whole number sends nothing', async () => {
    for (const documentId of ['4', -1, 0, 1.5, undefined, '4/../orders']) {
      expect((await settle(api().downloadDocument({ documentId }))).error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    }
  });
});

describe('the factory', () => {
  it('needs a read transport', () => {
    expect(() => createDocumentApi()).toThrow(TypeError);
    expect(Object.keys(api()).sort()).toEqual(['downloadDocument', 'listDocuments']);
  });
});
