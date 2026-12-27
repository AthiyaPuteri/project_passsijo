// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { ERROR_CODES } from './appError.js';
import { createResearchApi } from './researchApi.js';

const SHA_OF_PDF = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const version = (extra = {}) => ({ versionNo: 1, status: 'PUBLISHED', publishedAt: '2026-12-02T03:00:00Z', reportingPeriod: null, sha256: 'b'.repeat(64), file: { available: true, sizeBytes: 100 }, ...extra });
const item = (extra = {}) => ({ documentId: 102, title: 'Settlement T+2', publisher: 'Tim Riset BIONS', documentType: 'EDUCATION', accessClass: 'PUBLIC', symbols: ['BNSA'], currentVersion: version(), ...extra });
const transportOf = (data) => ({ get: vi.fn(async () => ({ data })) });
const code = (promise) => promise.then(() => null, (error) => error.code);

describe('the Research read service', () => {
  it('needs a read transport and OFFERS no write: five functions, nothing that posts', () => {
    expect(() => createResearchApi(null)).toThrow(TypeError);
    expect(Object.keys(createResearchApi(transportOf({}))).sort()).toEqual(['downloadVersion', 'getDocument', 'getVersion', 'listMostCited', 'listResearch']);
    const transport = { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() };
    createResearchApi(transport);
    expect(transport.post).not.toHaveBeenCalled();
  });

  it('listMostCited keeps the documents in the order of the server, each with its count; a count of nothing or a document twice is unreadable', async () => {
    const read = (data) => createResearchApi(transportOf({ days: 30, since: '2026-11-10T07:06:00Z', asOf: '2026-12-10T07:06:00Z', data })).listMostCited();
    expect(await read([item({ citations: 3 }), item({ documentId: 101, citations: 1 })])).toMatchObject({ days: 30, items: [{ documentId: 102, citations: 3 }, { documentId: 101, citations: 1 }] });
    for (const bad of [[item({ citations: 0 })], [item()], [item({ citations: 1 }), item({ citations: 1 })]]) expect(await code(read(bad))).toBe(ERROR_CODES.INVALID_RESPONSE);
  });

  it('listResearch asks for exactly page, pageSize and the two filters of the contract (no search, no sort)', async () => {
    const transport = transportOf({ data: [item()], page: 2, pageSize: 10, total: 11 });
    const signal = new AbortController().signal;
    await createResearchApi(transport).listResearch({ documentType: 'EDUCATION', symbol: 'BNSA', page: 2, pageSize: 10, signal });
    expect(transport.get).toHaveBeenCalledWith('/research', { signal, query: { page: 2, pageSize: 10, documentType: 'EDUCATION', symbol: 'BNSA' } });
    const plain = transportOf({ data: [], page: 1, pageSize: 10, total: 0 });
    await createResearchApi(plain).listResearch();
    expect(plain.get.mock.calls[0][1].query).toEqual({ page: 1, pageSize: 10 });
  });

  it.each([[{ page: 0 }], [{ page: 1.5 }], [{ pageSize: 0 }], [{ pageSize: 101 }], [{ documentType: 'NEWS' }], [{ symbol: 'bnsa' }], [{ symbol: '<b>' }], [{ symbol: 'ABCDEFGHIJKLM' }]])('listResearch %j is INVALID_REQUEST and sends NOTHING', async (input) => {
    const transport = transportOf({});
    expect(await code(createResearchApi(transport).listResearch(input))).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(transport.get).not.toHaveBeenCalled();
  });

  it('an answer about ANOTHER page, a document of another type, or a document that does not name the stock is INVALID_RESPONSE', async () => {
    expect(await code(createResearchApi(transportOf({ data: [], page: 1, pageSize: 10, total: 0 })).listResearch({ page: 2 }))).toBe(ERROR_CODES.INVALID_RESPONSE);
    expect(await code(createResearchApi(transportOf({ data: [item()], page: 1, pageSize: 10, total: 1 })).listResearch({ documentType: 'COMPANY' }))).toBe(ERROR_CODES.INVALID_RESPONSE);
    expect(await code(createResearchApi(transportOf({ data: [item()], page: 1, pageSize: 10, total: 1 })).listResearch({ symbol: 'XYZ' }))).toBe(ERROR_CODES.INVALID_RESPONSE);
  });

  it('getDocument and getVersion build the path from the numbers, and refuse an answer about another document or version', async () => {
    const document = { ...item(), canonicalUrl: null, licenseReference: 'L', currentVersion: { ...version(), authors: [] }, versions: [version()] };
    const transport = transportOf(document);
    await createResearchApi(transport).getDocument({ documentId: 102 });
    expect(transport.get.mock.calls[0][0]).toBe('/research/102');
    expect(await code(createResearchApi(transportOf({ ...document, documentId: 103 })).getDocument({ documentId: 102 }))).toBe(ERROR_CODES.INVALID_RESPONSE);
    const answer = { documentId: 102, ...version(), authors: [] };
    const versions = transportOf(answer);
    await createResearchApi(versions).getVersion({ documentId: 102, versionNo: 1 });
    expect(versions.get.mock.calls[0][0]).toBe('/research/102/versions/1');
    expect(await code(createResearchApi(transportOf({ ...answer, versionNo: 2 })).getVersion({ documentId: 102, versionNo: 1 }))).toBe(ERROR_CODES.INVALID_RESPONSE);
    expect(await code(createResearchApi(transportOf({ ...answer, documentId: 7 })).getVersion({ documentId: 102, versionNo: 1 }))).toBe(ERROR_CODES.INVALID_RESPONSE);
  });

  it.each([0, -1, 1.5, '3', null, undefined, 2 ** 60, NaN])('a document or version number of %j is INVALID_REQUEST and sends NOTHING (no path is built from it)', async (bad) => {
    const transport = transportOf({});
    const api = createResearchApi(transport);
    for (const call of [() => api.getDocument({ documentId: bad }), () => api.getVersion({ documentId: bad, versionNo: 1 }), () => api.getVersion({ documentId: 1, versionNo: bad }), () => api.downloadVersion({ documentId: bad, versionNo: 1 }), () => api.downloadVersion({ documentId: 1, versionNo: bad })]) {
      expect(await code(Promise.resolve().then(call))).toBe(ERROR_CODES.INVALID_REQUEST);
    }
    expect(transport.get).not.toHaveBeenCalled();
  });

  it('a failure of the transport passes through unchanged (the 404 of a document is the transport\'s AppError)', async () => {
    const failure = Object.assign(new Error('x'), { status: 404, code: 'RESEARCH_NOT_FOUND' });
    await expect(createResearchApi({ get: vi.fn(async () => { throw failure; }) }).getDocument({ documentId: 1 })).rejects.toBe(failure);
  });
});

describe('the PDF download (read only; checks before the browser gets the file)', () => {
  const PDF = '%PDF-1.4\n% contoh\n%%EOF\n';
  const pdfResult = async ({ type = 'application/pdf', status = 200, body = PDF, sha = undefined } = {}) => {
    const hash = sha ?? (await SHA_OF_PDF(PDF));
    const headers = new Headers({ 'Content-Type': type, 'X-Document-SHA256': hash });
    return { status, headers, data: new Blob([body], { type }), requestId: null };
  };
  const apiWith = (result) => {
    const transport = { get: vi.fn(async () => result) };
    return { api: createResearchApi(transport), transport };
  };

  it('asks for the Blob of THAT version by its two numbers, with no query and no header, and returns the checked result', async () => {
    const { api, transport } = apiWith(await pdfResult());
    const signal = new AbortController().signal;
    const result = await api.downloadVersion({ documentId: 101, versionNo: 2, expectedSha256: await SHA_OF_PDF(PDF), signal });
    expect(transport.get).toHaveBeenCalledWith('/research/101/versions/2/download', { signal, parseAs: 'blob' });
    expect(result.status).toBe(200);
  });

  it.each([
    ['a type that is not a PDF', { type: 'text/html' }],
    ['a status that is not 200', { status: 204 }],
    ['an empty file', { body: '' }],
    ['bytes that are not a PDF', { body: 'halaman web <html>' }],
    ['a hash header that is not a SHA-256', { sha: 'xyz' }],
    ['a hash header that is another version\'s', { sha: 'c'.repeat(64) }],
  ])('%s is INVALID_RESPONSE and is never handed on', async (_label, extra) => {
    const { api } = apiWith(await pdfResult(extra));
    expect(await code(api.downloadVersion({ documentId: 1, versionNo: 1, expectedSha256: await SHA_OF_PDF(PDF) }))).toBe(ERROR_CODES.INVALID_RESPONSE);
  });

  it('a file whose BYTES do not match the version\'s SHA-256 is refused even when the header says what the version says (the hash of the bytes is computed)', async () => {
    const tampered = '%PDF-1.4\n% lain\n%%EOF\n';
    const claimed = await SHA_OF_PDF(PDF);
    const { api } = apiWith(await pdfResult({ body: tampered, sha: claimed }));
    expect(await code(api.downloadVersion({ documentId: 1, versionNo: 1, expectedSha256: claimed }))).toBe(ERROR_CODES.INVALID_RESPONSE);
  });

  it('is never tried again by itself: one GET for a failure of any kind', async () => {
    const failure = Object.assign(new Error('x'), { status: 401, code: 'TOKEN_EXPIRED' });
    const transport = { get: vi.fn(async () => { throw failure; }) };
    await expect(createResearchApi(transport).downloadVersion({ documentId: 1, versionNo: 1 })).rejects.toBe(failure);
    expect(transport.get).toHaveBeenCalledTimes(1);
  });
});
