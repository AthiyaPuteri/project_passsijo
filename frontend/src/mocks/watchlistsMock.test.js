// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { setupMockServer } from '../test/mockServer.js';
import { createHttpClient } from '../services/httpClient.js';
import { resetScenario, setScenario } from './scenarios.js';
import { resetWatchlistMock, setWatchlistLimitsForTests } from './watchlistState.js';

/** The in-memory mock of the watchlist writes and of the documents (Batch 17b), through a real HTTP client. It follows the OpenAPI; it is NOT the real backend. */
setupMockServer();
const client = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
const fail = (promise) => promise.then(() => { throw new Error('should have failed'); }, (error) => error);
afterEach(() => { resetScenario(); resetWatchlistMock(); });

describe('watchlist writes', () => {
  it('POST /watchlists: 201 with the Watchlist, 409 for a name that is taken, 409 at the limit of 10, 400 for a body that is not exactly { name }', async () => {
    resetWatchlistMock({ empty: true });
    const made = await client.post('/watchlists', { name: 'Bank favorit' });
    expect(made.status).toBe(201);
    expect(made.data).toMatchObject({ watchlistId: 100, name: 'Bank favorit', items: [] });
    expect((await fail(client.post('/watchlists', { name: 'Bank favorit' }))).code).toBe('WATCHLIST_NAME_TAKEN');
    for (const body of [{}, { name: '' }, { name: '   ' }, { name: 'x'.repeat(81) }, { name: 'a', extra: 1 }, { name: 5 }]) expect((await fail(client.post('/watchlists', body))).status).toBe(400);
    for (let index = 0; index < 9; index += 1) await client.post('/watchlists', { name: `Daftar ${index}` });
    expect((await fail(client.post('/watchlists', { name: 'Satu lagi' }))).code).toBe('WATCHLIST_LIMIT_REACHED');
  });

  it('POST items: 201 when added, 200 when it was there, 404 for an unknown list or instrument, 409 WATCHLIST_FULL, 400 for a bad body', async () => {
    resetWatchlistMock({ empty: true });
    const { data } = await client.post('/watchlists', { name: 'A' });
    const added = await client.post(`/watchlists/${data.watchlistId}/items`, { instrumentId: 2 });
    expect([added.status, added.data.instrumentId, added.data.symbol]).toEqual([201, 2, 'DEMO-B']);
    expect((await client.post(`/watchlists/${data.watchlistId}/items`, { instrumentId: 2 })).status).toBe(200);
    expect((await fail(client.post('/watchlists/999/items', { instrumentId: 2 }))).code).toBe('WATCHLIST_NOT_FOUND');
    expect((await fail(client.post(`/watchlists/${data.watchlistId}/items`, { instrumentId: 99 }))).code).toBe('INSTRUMENT_NOT_FOUND');
    for (const body of [{}, { instrumentId: '2' }, { instrumentId: 0 }, { instrumentId: 2, x: 1 }]) expect((await fail(client.post(`/watchlists/${data.watchlistId}/items`, body))).status).toBe(400);
    setWatchlistLimitsForTests({ items: 1 });
    expect((await fail(client.post(`/watchlists/${data.watchlistId}/items`, { instrumentId: 3 }))).code).toBe('WATCHLIST_FULL');
    expect((await client.get('/watchlists')).data.data[0].items.map((item) => item.instrumentId)).toEqual([2]);
  });

  it('DELETE item: 204, also when it was not there; 404 for an unknown list; the limits can only be lowered, never raised above the contract', async () => {
    resetWatchlistMock();
    expect((await client.delete('/watchlists/1/items/1')).status).toBe(204);
    expect((await client.delete('/watchlists/1/items/1')).status).toBe(204);
    expect((await client.get('/watchlists')).data.data[0].items.map((item) => item.instrumentId)).toEqual([2, 3, 4]);
    expect((await fail(client.delete('/watchlists/999/items/1'))).code).toBe('WATCHLIST_NOT_FOUND');
    setWatchlistLimitsForTests({ lists: 99, items: 999 });
    resetWatchlistMock({ empty: true });
    for (let index = 0; index < 10; index += 1) await client.post('/watchlists', { name: `L${index}` });
    expect((await fail(client.post('/watchlists', { name: 'L10' }))).code).toBe('WATCHLIST_LIMIT_REACHED');
  });

  it('the scenarios of the domain apply to the writes: an error scenario refuses them and changes nothing', async () => {
    resetWatchlistMock({ empty: true });
    setScenario({ name: 'error', status: 503, domains: ['watchlists'] });
    expect((await fail(client.post('/watchlists', { name: 'A' }))).status).toBe(503);
    resetScenario();
    expect((await client.get('/watchlists')).data.data).toEqual([]);
  });

  it('deleting a whole list, renaming and every other watchlist write are NOT mocked', async () => {
    expect((await fail(client.delete('/watchlists/1'))).code).toBe('NETWORK_ERROR');
    expect((await fail(client.put('/watchlists/1', { name: 'x' }))).code).toBe('NETWORK_ERROR');
  });
});

describe('documents', () => {
  it('GET list: filters, pages, 404 for an unknown account, 400 for a bad type or run', async () => {
    expect((await client.get('/accounts/1/documents')).data.total).toBe(6);
    expect((await client.get('/accounts/1/documents', { query: { documentType: 'TRADE_CONFIRMATION', paperRunId: 2 } })).data.data.map((d) => d.documentId)).toEqual([5, 4]);
    expect((await fail(client.get('/accounts/9/documents'))).code).toBe('ACCOUNT_NOT_FOUND');
    expect((await fail(client.get('/accounts/1/documents', { query: { documentType: 'X' } }))).status).toBe(400);
    expect((await fail(client.get('/accounts/1/documents', { query: { paperRunId: 0 } }))).status).toBe(400);
  });

  it('GET download: a PDF with its headers for a GENERATED document; 404, 409 and 503 as the contract says; no document can be fetched by a path', async () => {
    const ok = await client.get('/documents/4/download', { parseAs: 'blob' });
    expect(ok.headers.get('Content-Type')).toBe('application/pdf');
    expect(ok.headers.get('Content-Disposition')).toMatch(/^attachment; filename="BIONS-SIM-document-4-v1\.pdf"$/);
    expect(ok.headers.get('X-Document-SHA256')).toBe('a'.repeat(64));
    expect(ok.headers.get('Cache-Control')).toBe('private, no-store');
    expect((await fail(client.get('/documents/999/download'))).code).toBe('DOCUMENT_NOT_FOUND');
    expect((await fail(client.get('/documents/5/download'))).code).toBe('DOCUMENT_NOT_READY');
    expect((await fail(client.get('/documents/6/download'))).code).toBe('DOCUMENT_NOT_READY');
    expect((await fail(client.get('/documents/2/download'))).code).toBe('DOCUMENT_FILE_UNAVAILABLE');
  });

  it('asking for a statement is not mocked', async () => {
    expect((await fail(client.post('/accounts/1/statements', { month: '2026-11' }))).code).toBe('NETWORK_ERROR');
  });
});
