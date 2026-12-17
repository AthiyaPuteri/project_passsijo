// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { normalizeDocuments, readDocumentHash } from './documentContract.js';

const HASH = 'c'.repeat(64);
const doc = (over = {}) => ({ documentId: 7, accountId: 1, paperRunId: 2, documentType: 'TRADE_CONFIRMATION', orderId: 3, period: null, versionNo: 1, templateVersion: 'SIM-DOC-1', dataCutoffAt: '2026-12-01T00:00:00Z', status: 'GENERATED', sha256: HASH, isSimulated: true, createdAt: '2026-12-01T00:00:00Z', generatedAt: '2026-12-01T00:01:00Z', downloadPath: '/api/v1/documents/7/download', ...over });
const page = (data, over = {}) => ({ data, page: 1, pageSize: 10, total: data.length, ...over });

describe('normalizeDocuments', () => {
  it('reads a page and keeps only what a screen uses', () => {
    const answer = normalizeDocuments(page([doc()]), 1);
    expect(answer.documents[0]).toEqual({ documentId: 7, accountId: 1, paperRunId: 2, documentType: 'TRADE_CONFIRMATION', orderId: 3, period: null, versionNo: 1, status: 'GENERATED', sha256: HASH, createdAt: '2026-12-01T00:00:00Z', generatedAt: '2026-12-01T00:01:00Z' });
    expect(answer).toMatchObject({ page: 1, pageSize: 10, total: 1 });
  });
  it('a PENDING or FAILED document needs no hash or time, and a statement needs its period', () => {
    expect(normalizeDocuments(page([doc({ status: 'PENDING', sha256: null, generatedAt: null, downloadPath: null })]), 1).documents[0].status).toBe('PENDING');
    const statement = doc({ documentType: 'MONTHLY_STATEMENT', orderId: null, period: { month: '2026-11', start: '2026-11-01', end: '2026-11-30' } });
    expect(normalizeDocuments(page([statement]), 1).documents[0].period.month).toBe('2026-11');
    expect(() => normalizeDocuments(page([{ ...statement, period: null }]), 1)).toThrow(TypeError);
  });
  it.each([
    ['another account', doc({ accountId: 2 })],
    ['a document that is not a simulation', doc({ isSimulated: false })],
    ['an unknown type', doc({ documentType: 'TAX_FORM' })],
    ['an unknown status', doc({ status: 'READY' })],
    ['a generated document without its hash', doc({ sha256: null })],
    ['a hash that is not 64 hex characters', doc({ sha256: 'xyz' })],
    ['a generated document without its time', doc({ generatedAt: null })],
    ['a downloadPath of another document', doc({ downloadPath: '/api/v1/documents/8/download' })],
    ['a downloadPath that is a URL elsewhere', doc({ downloadPath: 'https://evil.test/x.pdf' })],
    ['an id that is text', doc({ documentId: '7' })],
    ['a month that is not a month', doc({ documentType: 'MONTHLY_STATEMENT', orderId: null, period: { month: '2026-13', start: '2026-11-01', end: '2026-11-30' } })],
  ])('refuses %s as a whole', (_name, bad) => {
    expect(() => normalizeDocuments(page([doc(), bad]), 1)).toThrow(TypeError);
  });
  it('refuses a body that is not a page, a repeated document and a page longer than its size', () => {
    expect(() => normalizeDocuments({ data: 'x' }, 1)).toThrow(TypeError);
    expect(() => normalizeDocuments(page([doc(), doc()]), 1)).toThrow(TypeError);
    expect(() => normalizeDocuments(page([doc(), doc({ documentId: 8, downloadPath: '/api/v1/documents/8/download' })], { pageSize: 1 }), 1)).toThrow(TypeError);
    expect(() => normalizeDocuments(page([], { page: 0 }), 1)).toThrow(TypeError);
  });
});

describe('readDocumentHash', () => {
  it('accepts 64 hex characters (any case, trimmed) and nothing else', () => {
    expect(readDocumentHash(` ${HASH.toUpperCase()} `)).toBe(HASH);
    for (const value of [null, undefined, '', 'abc', 'g'.repeat(64), 123]) expect(readDocumentHash(value)).toBeNull();
  });
});
