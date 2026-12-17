// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DOCUMENT_TABS, describeDocument, describeDownloadError, monthLabel } from './documentModel.js';

const base = { documentId: 7, accountId: 1, paperRunId: 2, documentType: 'TRADE_CONFIRMATION', orderId: 3, period: null, versionNo: 1, status: 'GENERATED', sha256: 'a'.repeat(64), createdAt: '2026-12-10T06:50:00Z', generatedAt: '2026-12-10T06:51:00Z' };

describe('describeDocument', () => {
  it('words only what the contract gives: a confirmation names its order, not its figures', () => {
    expect(describeDocument(base)).toMatchObject({ id: 7, title: 'Konfirmasi transaksi', subtitle: 'Order 3', run: 'Run 2', created: '10 Des 2026', status: { label: 'Siap', tone: 'aktif' }, canDownload: true });
  });
  it('a statement is named by its period month and says the period', () => {
    const row = describeDocument({ ...base, documentType: 'MONTHLY_STATEMENT', orderId: null, period: { month: '2026-11', start: '2026-11-01', end: '2026-11-30' } });
    expect(row.title).toBe('Laporan bulanan November 2026');
    expect(row.subtitle).toBe('Periode 1 Nov 2026 – 30 Nov 2026');
  });
  it('PENDING and FAILED have no download and say why; a later version says so', () => {
    expect(describeDocument({ ...base, status: 'PENDING', sha256: null })).toMatchObject({ canDownload: false, status: { label: 'Sedang dibuat' }, note: 'Belum bisa diunduh' });
    expect(describeDocument({ ...base, status: 'FAILED', sha256: null, versionNo: 2 })).toMatchObject({ canDownload: false, status: { label: 'Gagal dibuat' }, subtitle: 'Order 3, versi 2' });
  });
  it('invents no date: availability of a future statement is not a field of a document', () => {
    expect(JSON.stringify(describeDocument(base))).not.toMatch(/Tersedia/);
  });
});

describe('monthLabel and the tabs', () => {
  it('names the months in Indonesian', () => {
    expect(monthLabel('2026-01')).toBe('Januari 2026');
    expect(monthLabel('2026-12')).toBe('Desember 2026');
    expect(DOCUMENT_TABS.map((tab) => tab.label)).toEqual(['Semua', 'Konfirmasi transaksi', 'Laporan bulanan']);
  });
});

describe('describeDownloadError', () => {
  it.each([
    ['DOCUMENT_NOT_READY', 409, 'belum siap', true],
    ['DOCUMENT_NOT_FOUND', 404, 'tidak ditemukan', true],
    ['DOCUMENT_FILE_UNAVAILABLE', 503, 'tidak tersedia', false],
    ['INVALID_RESPONSE', null, 'bukan PDF', false],
    ['NETWORK_ERROR', null, 'terputus', false],
    ['DOWNLOAD_UNSUPPORTED', null, 'Peramban', false],
  ])('%s says it in words and %s the list', (code, status, word, reload) => {
    const words = describeDownloadError({ code, status });
    expect(words.text).toContain(word);
    expect(words.reload).toBe(reload);
  });
  it('never shows the server\'s own text', () => {
    expect(describeDownloadError({ code: 'X', status: 500, message: 'raw stack trace' }).text).not.toMatch(/raw|stack/);
  });
});
