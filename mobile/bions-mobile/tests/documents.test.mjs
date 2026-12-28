import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

process.env.EXPO_PUBLIC_API_BASE_URL = 'http://api.test';
const { useAuthStore } = await import('../src/store/useAuthStore.js');
const docs = await import('../src/services/documentService.js');
const d = await import('../src/utils/documents.js');
const { shared, setAvailable } = await import('./support/stub-expo-sharing.mjs');
const { written } = await import('./support/stub-expo-file-system.mjs');

const realFetch = globalThis.fetch;
let calls;
const PDF = new TextEncoder().encode('%PDF-1.7 SIMULASI');
const PDF_SHA = createHash('sha256').update(PDF).digest('hex');
function fakeFetch(handler) {
  globalThis.fetch = async (url, init) => {
    const path = String(url).replace('http://api.test/api/v1', '');
    calls.push({
      path,
      method: init.method,
      headers: init.headers,
      body: init.body ? JSON.parse(init.body) : undefined,
    });
    return handler(path, init);
  };
}

beforeEach(() => {
  calls = [];
  shared.length = 0;
  written.length = 0;
  setAvailable(true);
  useAuthStore.setState({ status: 'signedIn', accessToken: 'tok', user: { userId: 1 } });
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const trade = {
  documentId: 7,
  paperRunId: 2,
  documentType: 'TRADE_CONFIRMATION',
  orderId: 991,
  versionNo: 1,
  status: 'GENERATED',
  sha256: PDF_SHA,
  createdAt: '2026-12-10T02:00:00Z',
  generatedAt: '2026-12-10T02:01:00Z',
};
const monthly = {
  documentId: 8,
  paperRunId: 2,
  documentType: 'MONTHLY_STATEMENT',
  period: { month: '2026-11' },
  versionNo: 2,
  status: 'PENDING',
  sha256: null,
  createdAt: '2026-12-01T01:00:00Z',
  generatedAt: null,
};

test('titles, subtitles and status follow frame A7', () => {
  assert.equal(d.documentTitle(trade), 'Konfirmasi order #991');
  assert.equal(d.documentTitle(monthly), 'Laporan bulanan November 2026');
  // paperRunId 2 adalah ID bersama semua akun; yang tampil nomor run milik akun ini.
  const runs = [{ paperRunId: 2, runNumber: 1 }];
  assert.equal(d.documentSubtitle(trade, d.runNumberOf(runs, trade.paperRunId)), 'Run 1, 10 Des 2026');
  assert.equal(d.documentSubtitle(monthly, d.runNumberOf(runs, 2)), 'Run 1, 1 Des 2026, versi 2');
  assert.equal(d.documentSubtitle(trade, d.runNumberOf([], 2)), '10 Des 2026', 'the id is never shown instead');
  assert.deepEqual(d.documentStatus(trade), { label: 'Siap', tone: 'done', icon: 'check-circle', ready: true });
  assert.equal(d.documentStatus(monthly).ready, false);
  assert.equal(d.documentStatus({ status: 'FAILED' }).label, 'Gagal dibuat');
});

test('last finished month uses the Jakarta calendar', () => {
  assert.equal(d.lastFinishedMonth(Date.parse('2026-12-17T07:00:00Z')), '2026-11');
  assert.equal(d.lastFinishedMonth(Date.parse('2026-12-31T17:30:00Z')), '2026-12', '00.30 WIB on 1 Jan 2027');
  assert.equal(d.lastFinishedMonth(Date.parse('2027-01-15T00:00:00Z')), '2026-12');
  assert.equal(d.monthLabel('2026-11'), 'November 2026');
  assert.equal(d.monthLabel('2026-13'), '');
});

test('list query and statement request match the OpenAPI', async () => {
  fakeFetch((path) => {
    if (path.startsWith('/accounts/3/documents'))
      return new Response(JSON.stringify({ data: [], page: 1, pageSize: 20, total: 0 }));
    return new Response(JSON.stringify({ ...monthly }), { status: 202 });
  });
  await docs.listDocuments({ accountId: 3, documentType: 'MONTHLY_STATEMENT', page: 1 });
  assert.equal(calls[0].path, '/accounts/3/documents?page=1&pageSize=20&documentType=MONTHLY_STATEMENT');
  await docs.listDocuments({ accountId: 3, documentType: null });
  assert.equal(calls[1].path, '/accounts/3/documents?page=1&pageSize=20');
  await docs.requestStatement(3, '2026-11');
  assert.deepEqual([calls[2].method, calls[2].body], ['POST', { month: '2026-11' }]);
});

test('PDF is opened only when its SHA-256 matches', async () => {
  fakeFetch(() => new Response(PDF, { status: 200, headers: { 'Content-Type': 'application/pdf' } }));
  await docs.openDocumentPdf(trade, 'Konfirmasi order #991');
  assert.equal(calls[0].path, '/documents/7/download');
  assert.equal(calls[0].headers.Authorization, 'Bearer tok');
  assert.equal(shared.length, 1);
  assert.equal(shared[0].uri, 'cache://bions-sim-dokumen-7-v1.pdf');
  assert.equal(shared[0].options.mimeType, 'application/pdf');

  await assert.rejects(docs.openDocumentPdf({ ...trade, sha256: 'ab'.repeat(32) }, 't'), { code: 'FILE_CHECK_FAILED' });
  assert.equal(shared.length, 1, 'mismatching file is not shared');
  assert.equal(written.length, 1, 'mismatching file is not written');
});

test('header SHA is used when the document has none; no sharing means no download', async () => {
  fakeFetch(() => new Response(PDF, { status: 200, headers: { 'Content-Type': 'application/pdf', 'X-Document-SHA256': 'cd'.repeat(32) } }));
  await assert.rejects(docs.openDocumentPdf({ ...trade, sha256: null }, 't'), { code: 'FILE_CHECK_FAILED' });

  setAvailable(false);
  calls = [];
  await assert.rejects(docs.openDocumentPdf(trade, 't'), { code: 'SHARING_UNAVAILABLE' });
  assert.equal(calls.length, 0);
});

test('a document that is not ready gives the server error, not a file', async () => {
  fakeFetch(() => new Response(JSON.stringify({ error: { code: 'DOCUMENT_NOT_READY' } }), { status: 409 }));
  await assert.rejects(docs.openDocumentPdf(trade, 't'), { code: 'DOCUMENT_NOT_READY' });
  assert.equal(shared.length, 0);
});
