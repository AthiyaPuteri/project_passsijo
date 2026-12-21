// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { normalizeResearchDocument, normalizeResearchListItem, normalizeResearchPage, normalizeResearchVersion, normalizeResearchVersionAnswer, normalizeResearchVersionDetail } from './researchContract.js';
import { parseResearchFilters, parseVersionParam, researchFilterSearch } from './researchFilters.js';

const SHA = 'a'.repeat(64);
const version = (extra = {}) => ({ versionNo: 2, status: 'PUBLISHED', publishedAt: '2026-12-08T03:00:00Z', reportingPeriod: null, sha256: SHA, file: { available: true, sizeBytes: 2048 }, ...extra });
const author = (extra = {}) => ({ authorId: 1, displayName: 'Tim Riset BIONS', organization: null, authorType: 'EDITORIAL', role: 'LEAD', conflictDisclosure: 'Tidak ada.', ...extra });
const item = (extra = {}) => ({ documentId: 101, title: 'Membaca order limit', publisher: 'Tim Riset BIONS', documentType: 'EDUCATION', accessClass: 'PUBLIC', symbols: [], currentVersion: version(), ...extra });
const doc = (extra = {}) => ({ ...item(), canonicalUrl: 'https://contoh.example/x', licenseReference: 'LIS-1', currentVersion: { ...version(), authors: [author()], tradingIdeas: [{ symbol: 'ABCD', direction: 'BUY' }] }, versions: [version(), version({ versionNo: 1, status: 'SUPERSEDED' })], ...extra });

describe('normalizeResearchVersion', () => {
  it('keeps the contract fields, lower-cases the hash, accepts a null hash, period and size', () => {
    expect(normalizeResearchVersion(version({ sha256: SHA.toUpperCase() })).sha256).toBe(SHA);
    expect(normalizeResearchVersion(version({ sha256: null, reportingPeriod: 'Kuartal III 2026', file: { available: false, sizeBytes: null } }))).toMatchObject({ sha256: null, reportingPeriod: 'Kuartal III 2026', file: { available: false, sizeBytes: null } });
  });
  it.each([
    [{ versionNo: 0 }], [{ versionNo: '2' }], [{ versionNo: 1.5 }], [{ status: 'DRAFT' }], [{ status: 'IN_REVIEW' }], [{ publishedAt: 'kemarin' }], [{ publishedAt: undefined }], [{ sha256: 'xyz' }], [{ sha256: 5 }], [{ file: null }], [{ file: { available: 'yes' } }], [{ file: { available: true, sizeBytes: -1 } }], [{ file: { available: true, sizeBytes: 1.5 } }],
  ])('a version %j is unreadable (a TypeError, never a guess)', (extra) => {
    expect(() => normalizeResearchVersion(version(extra))).toThrow(TypeError);
  });
});

describe('normalizeResearchListItem / normalizeResearchPage', () => {
  it('keeps what the contract gives, drops anything else, and has NO summary or article field', () => {
    const answer = normalizeResearchListItem(item({ summary: 'ringkasan', body: 'isi', extra: 1 }));
    expect(Object.keys(answer).sort()).toEqual(['accessClass', 'currentVersion', 'documentId', 'documentType', 'publisher', 'symbols', 'title']);
    expect(normalizeResearchListItem(item({ currentVersion: null })).currentVersion).toBeNull();
  });
  it.each([
    [{ documentId: 0 }], [{ title: '' }], [{ title: 'x'.repeat(401) }], [{ publisher: 5 }], [{ documentType: 'NEWS' }], [{ documentType: 'education' }], [{ accessClass: 'SECRET' }], [{ symbols: 'BNSA' }], [{ symbols: ['A', 'A'] }], [{ symbols: [5] }], [{ currentVersion: 'v2' }],
  ])('an item %j is unreadable', (extra) => expect(() => normalizeResearchListItem(item(extra))).toThrow(TypeError));
  const page = (extra = {}) => ({ data: [item()], page: 1, pageSize: 10, total: 1, ...extra });
  it('reads a page and keeps the server\'s total', () => {
    expect(normalizeResearchPage(page({ total: 57 }))).toMatchObject({ page: 1, pageSize: 10, total: 57, items: [{ documentId: 101 }] });
    expect(normalizeResearchPage(page({ data: [], total: 0 })).items).toEqual([]);
  });
  it.each([[{ data: 'x' }], [{ page: 0 }], [{ pageSize: 101 }], [{ pageSize: 0 }], [{ total: -1 }], [{ total: '1' }], [{ pageSize: 1, data: [item(), item({ documentId: 102 })] }], [{ data: [item(), item()] }]])('a page %j is unreadable', (extra) => expect(() => normalizeResearchPage(page(extra))).toThrow(TypeError));
  it.each([null, [], 'x'])('%j is not a page', (value) => expect(() => normalizeResearchPage(value)).toThrow(TypeError));
});

describe('normalizeResearchDocument / versions / authors', () => {
  it('reads the document: versions newest first, the current version with authors; trading ideas and the canonical link are DROPPED', () => {
    const answer = normalizeResearchDocument(doc());
    expect(answer.versions.map((entry) => entry.versionNo)).toEqual([2, 1]);
    expect(answer.currentVersion.authors).toEqual([author()]);
    expect(JSON.stringify(answer)).not.toMatch(/tradingIdeas|BUY|canonicalUrl|contoh\.example/);
    expect(answer.licenseReference).toBe('LIS-1');
  });
  it('a document without a published version has a null current version', () => {
    expect(normalizeResearchDocument(doc({ currentVersion: null, versions: [] })).currentVersion).toBeNull();
  });
  it.each([
    [{ versions: 'x' }], [{ versions: [version(), version()] }], [{ currentVersion: { ...version({ versionNo: 9 }), authors: [] } }], [{ currentVersion: { ...version(), authors: 'x' } }], [{ currentVersion: { ...version(), authors: [author(), author()] } }],
    [{ currentVersion: { ...version(), authors: [author({ role: 'BOSS' })] } }], [{ currentVersion: { ...version(), authors: [author({ authorType: 'ROBOT' })] } }], [{ currentVersion: { ...version(), authors: [author({ displayName: '' })] } }], [{ currentVersion: { ...version(), authors: [], tradingIdeas: 'x' } }],
  ])('a document %j is unreadable', (extra) => expect(() => normalizeResearchDocument(doc(extra))).toThrow(TypeError));
  it('a version answer names its document, and its authors are required', () => {
    expect(normalizeResearchVersionAnswer({ documentId: 101, ...version(), authors: [author()], tradingIdeas: [] })).toMatchObject({ documentId: 101, versionNo: 2 });
    expect(() => normalizeResearchVersionAnswer({ ...version(), authors: [] })).toThrow(TypeError);
    expect(() => normalizeResearchVersionDetail({ ...version() })).toThrow(TypeError);
  });
  it('HTML-looking text is kept AS TEXT, unchanged', () => {
    expect(normalizeResearchListItem(item({ title: '<script>alert(1)</script>' })).title).toBe('<script>alert(1)</script>');
  });
});

describe('the filters of the address', () => {
  const params = (text) => new URLSearchParams(text);
  it('knows documentType, symbol and page, and nothing else; invalid values are ignored and reported, never fixed', () => {
    expect(parseResearchFilters(params('type=EDUCATION&symbol=BNSA&page=3'))).toEqual({ documentType: 'EDUCATION', symbol: 'BNSA', page: 3, invalid: [] });
    expect(parseResearchFilters(params('type=NEWS&symbol=bnsa&page=abc'))).toEqual({ documentType: null, symbol: null, page: 1, invalid: ['type', 'symbol'] });
    expect(parseResearchFilters(params('q=cari&sort=asc&status=OPEN'))).toEqual({ documentType: null, symbol: null, page: 1, invalid: [] });
    for (const bad of ['0', '-1', '1e3', '2.5', '99999999']) expect(parseResearchFilters(params(`page=${bad}`)).page).toBe(1);
  });
  it('writes no parameter for "all" and for page 1', () => {
    expect(researchFilterSearch({ documentType: null, symbol: null, page: 1 })).toEqual({});
    expect(researchFilterSearch({ documentType: 'COMPANY', symbol: 'BNSA', page: 2 })).toEqual({ type: 'COMPANY', symbol: 'BNSA', page: '2' });
  });
  it('the version of the address is a plain positive number, else the current version', () => {
    expect(parseVersionParam('2')).toBe(2);
    for (const bad of [null, '', '0', '-1', '1.5', 'x', '007', '1e3', '9999999']) expect(parseVersionParam(bad)).toBeNull();
  });
});
