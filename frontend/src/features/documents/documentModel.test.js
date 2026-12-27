// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DOCUMENT_TABS, describeDocument, describeDownloadError, monthLabel, statementMonths } from './documentModel.js';

const base = { documentId: 7, accountId: 1, paperRunId: 2, documentType: 'TRADE_CONFIRMATION', orderId: 3, period: null, versionNo: 1, status: 'GENERATED', sha256: 'a'.repeat(64), createdAt: '2026-12-10T06:50:00Z', generatedAt: '2026-12-10T06:51:00Z' };

const RUNS = new Map([[2, 2], [1, 1]]);

describe('describeDocument', () => {
  it('words only what the contract gives: a confirmation names its order, not its figures', () => {
    expect(describeDocument(base, RUNS)).toMatchObject({ id: 7, title: 'Konfirmasi transaksi', subtitle: 'Order 3', run: 'Run 2', created: '10 Des 2026', status: { label: 'Siap', tone: 'aktif' }, canDownload: true });
  });
  it('a statement is named by its period month and says the period', () => {
    const row = describeDocument({ ...base, documentType: 'MONTHLY_STATEMENT', orderId: null, period: { month: '2026-11', start: '2026-11-01', end: '2026-11-30' } });
    expect(row.title).toBe('Laporan bulanan November 2026');
    expect(row.subtitle).toBe('Periode 1 Nov 2026 – 30 Nov 2026');
  });
  it('PENDING and FAILED have no download and say why; a later version says so', () => {
    expect(describeDocument({ ...base, status: 'PENDING', sha256: null }, RUNS)).toMatchObject({ canDownload: false, status: { label: 'Sedang dibuat' }, note: 'Belum bisa diunduh' });
    expect(describeDocument({ ...base, status: 'FAILED', sha256: null, versionNo: 2 }, RUNS)).toMatchObject({ canDownload: false, status: { label: 'Gagal dibuat' }, subtitle: 'Order 3, versi 2' });
  });
  it('the run is the account\'s own run NUMBER, never the run id (PM-04): the id 41 of a run that is the account\'s third run says "Run 3"', () => {
    expect(describeDocument({ ...base, paperRunId: 41 }, new Map([[41, 3]])).run).toBe('Run 3');
    expect(describeDocument({ ...base, paperRunId: 2 }, new Map([[2, 7]])).run).toBe('Run 7');
  });
  it('a run whose number is not known is just "Run": the id is not shown in its place and no number is guessed', () => {
    for (const map of [new Map(), new Map([[2, null]]), new Map([[9, 4]])]) {
      const row = describeDocument({ ...base, paperRunId: 2 }, map);
      expect(row.run).toBe('Run');
      expect(row.run).not.toMatch(/2/);
    }
    expect(describeDocument(base).run).toBe('Run'); // no map at all
  });
  it('invents no date: availability of a future statement is not a field of a document', () => {
    expect(JSON.stringify(describeDocument(base, RUNS))).not.toMatch(/Tersedia/);
  });
});

describe('monthLabel and the tabs', () => {
  it('names the months in Indonesian', () => {
    expect(monthLabel('2026-01')).toBe('Januari 2026');
    expect(monthLabel('2026-12')).toBe('Desember 2026');
    expect(DOCUMENT_TABS.map((tab) => tab.key)).toEqual(['tab.all', 'tab.TRADE_CONFIRMATION', 'tab.MONTHLY_STATEMENT']);
    expect(monthLabel('2026-12', 'en')).toBe('December 2026');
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

describe('statementMonths (the months that can be asked for)', () => {
  const run = (paperRunId, startedAt, endedAt = null) => ({ paperRunId, runNumber: paperRunId, startedAt, endedAt, status: endedAt ? 'ARCHIVED' : 'ACTIVE' });
  const idsAt = (runs, now) => statementMonths(runs, new Date(now)).map((item) => item.id);

  it('every finished month in which a run was active, the newest first; the running month is not offered', () => {
    const runs = [run(1, '2026-10-20T03:00:00Z', '2026-12-05T03:00:00Z'), run(2, '2026-12-05T03:00:00Z')];
    expect(idsAt(runs, '2026-12-27T03:00:00Z')).toEqual(['1:2026-11', '1:2026-10']);
    expect(idsAt(runs, '2027-02-03T03:00:00Z')).toEqual(['2:2027-01', '2:2026-12', '1:2026-12', '1:2026-11', '1:2026-10']);
    expect(statementMonths(runs, new Date('2026-12-27T03:00:00Z'))[0]).toMatchObject({ paperRunId: 1, month: '2026-11', label: 'November 2026', run: 'Run 1' });
  });

  it('a month is over at midnight in Jakarta, not in UTC; a run that started this month has none; never more than twelve', () => {
    const runs = [run(1, '2026-12-01T03:00:00Z')];
    expect(idsAt(runs, '2026-12-31T16:59:59Z')).toEqual([]);
    expect(idsAt(runs, '2026-12-31T17:00:00Z')).toEqual(['1:2026-12']);
    expect(idsAt([run(1, '2020-01-01T03:00:00Z')], '2026-12-27T03:00:00Z')).toHaveLength(12);
  });
});
