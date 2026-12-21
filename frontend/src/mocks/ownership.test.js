// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';
import { MOCK_ONLY_SIGN_IN_PHRASE, MOCK_ONLY_VERIFICATION_CODE } from './auth/credentials.js';
import { resetAuthMock } from './auth/index.js';
import { resetScenario, setScenario } from './scenarios.js';

/**
 * REG-07 (Batch 18c): the mock API enforces who owns what. A customer who registered owns none of the demo data; the demo customer keeps all of it. It describes the MOCK, not the real backend. The password is made up.
 */
setupMockServer();
const client = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
const fail = (promise) => promise.then(() => { throw new Error('should have failed'); }, (error) => error);
afterEach(() => { resetScenario(); resetAuthMock(); });

const PASSWORD = 'synthetic-test-password-one';
const as = (token) => ({ headers: { Authorization: `Bearer ${token}` } });

async function demoToken() {
  return (await client.post('/auth/login', { username: 'raka_demo', password: MOCK_ONLY_SIGN_IN_PHRASE, clientType: 'WEB' })).data.accessToken;
}

async function newCustomerToken(username = 'budi.sim_01') {
  await client.post('/auth/register', { username, email: `${username}@example.test`, password: PASSWORD });
  const asked = await client.post('/auth/login', { username, password: PASSWORD, clientType: 'WEB' });
  return (await client.post('/auth/login/verify', { challengeId: asked.data.challengeId, code: MOCK_ONLY_VERIFICATION_CODE })).data.accessToken;
}

/** The ids of the demo customer's data, read as the demo customer. */
async function demoIds(token) {
  const accountId = (await client.get('/accounts', as(token))).data.data[0].accountId;
  const documents = (await client.get(`/accounts/${accountId}/documents`, as(token))).data.data;
  const orders = (await client.get('/orders', { ...as(token), query: { accountId } })).data.data;
  return { accountId, documentId: documents.find((item) => item.status === 'GENERATED').documentId, orderId: orders[0].orderId };
}

describe('1. the demo customer keeps the demo data', () => {
  it('accounts, account detail, cash, positions, performance, documents, orders, notifications, watchlists, devices, consents', async () => {
    const token = await demoToken();
    const { accountId, orderId, documentId } = await demoIds(token);
    expect((await client.get('/accounts', as(token))).data.data).toHaveLength(1);
    expect((await client.get(`/accounts/${accountId}`, as(token))).data.accountId).toBe(accountId);
    for (const part of ['cash', 'positions', 'performance']) expect((await client.get(`/accounts/${accountId}/${part}`, as(token))).status, part).toBe(200);
    expect((await client.get(`/orders/${orderId}`, as(token))).status).toBe(200);
    expect((await client.get(`/documents/${documentId}/download`, as(token))).status).toBe(200);
    expect((await client.get('/notifications', as(token))).data.total).toBe(23);
    expect((await client.get('/watchlists', as(token))).data.data.length).toBeGreaterThan(0);
    expect((await client.get('/me/devices', as(token))).data.data).toHaveLength(4);
    expect((await client.get('/me/consents', as(token))).data.data.find((item) => item.purposeCode === 'TERMS_ACCEPTANCE')).toMatchObject({ status: 'ACCEPTED', permitted: true });
    expect((await client.get('/me/profile', as(token))).status).toBe(200);
  });

  it('a request with no token, or with a token the mock never issued, is still the demo dataset (as before 18c)', async () => {
    expect((await client.get('/accounts')).data.data).toHaveLength(1);
    expect((await client.get('/accounts', as('test-only-token'))).data.data).toHaveLength(1);
  });

  it('a fixture user other than the demo customer also still sees the demo dataset (A40: only a customer who REGISTERED is isolated)', async () => {
    const asked = await client.post('/auth/login', { username: 'pengguna_baru', password: MOCK_ONLY_SIGN_IN_PHRASE, clientType: 'WEB' });
    const token = (await client.post('/auth/login/verify', { challengeId: asked.data.challengeId, code: MOCK_ONLY_VERIFICATION_CODE })).data.accessToken;
    expect((await client.get('/accounts', as(token))).data.data).toHaveLength(1);
  });

  it('a scenario still applies to the demo customer', async () => {
    const token = await demoToken();
    setScenario({ name: 'error', status: 503, domains: ['accounts'] });
    expect((await fail(client.get('/accounts', as(token)))).status).toBe(503);
  });
});

describe('2-6. a newly registered customer owns none of it', () => {
  it('has no account', async () => {
    const token = await newCustomerToken();
    expect((await client.get('/accounts', as(token))).data).toEqual({ data: [] });
  });

  it('cannot read the demo account or anything under it', async () => {
    const demo = await demoToken();
    const { accountId } = await demoIds(demo);
    const token = await newCustomerToken();
    for (const path of ['', '/cash', '/positions', '/performance', '/runs', '/documents', '/statements', '/transfers']) {
      const error = await fail(client.get(`/accounts/${accountId}${path}`, as(token)));
      expect(error, path).toMatchObject({ status: 404, code: 'ACCOUNT_NOT_FOUND' });
    }
  });

  it('cannot read the demo account\'s paper runs, whatever the query', async () => {
    const demo = await demoToken();
    const { accountId } = await demoIds(demo);
    const token = await newCustomerToken();
    expect((await fail(client.get(`/accounts/${accountId}/positions`, { ...as(token), query: { paperRunId: 1 } }))).status).toBe(404);
    expect((await fail(client.get(`/accounts/${accountId}/cash`, { ...as(token), query: { paperRunId: 1 } }))).status).toBe(404);
    expect((await fail(client.get(`/accounts/${accountId}/documents`, { ...as(token), query: { paperRunId: 1 } }))).status).toBe(404);
  });

  it('cannot read, estimate, place or look up the demo orders', async () => {
    const demo = await demoToken();
    const { accountId, orderId } = await demoIds(demo);
    const token = await newCustomerToken();
    expect((await fail(client.get('/orders', { ...as(token), query: { accountId } }))).code).toBe('ACCOUNT_NOT_FOUND');
    expect((await fail(client.get(`/orders/${orderId}`, as(token)))).code).toBe('ORDER_NOT_FOUND');
    expect((await fail(client.get('/orders/estimate', { ...as(token), query: { accountId } }))).code).toBe('ACCOUNT_NOT_FOUND');
    expect((await fail(client.post('/orders', { accountId }, { headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': '5f1c2b8e-8a39-4f4e-9d52-0c8a7a3f9b11' } }))).code).toBe('ACCOUNT_NOT_FOUND');
    expect((await fail(client.get('/requests/5f1c2b8e-8a39-4f4e-9d52-0c8a7a3f9b11', as(token)))).code).toBe('REQUEST_NOT_FOUND');
    expect((await client.get(`/orders/${orderId}`, as(demo))).status).toBe(200); // nothing was changed for the demo customer
  });

  it('cannot read or download the demo documents', async () => {
    const demo = await demoToken();
    const { accountId, documentId } = await demoIds(demo);
    const token = await newCustomerToken();
    expect((await fail(client.get(`/accounts/${accountId}/documents`, as(token)))).code).toBe('ACCOUNT_NOT_FOUND');
    expect((await fail(client.get(`/documents/${documentId}/download`, as(token)))).code).toBe('DOCUMENT_NOT_FOUND');
    expect((await fail(client.get(`/documents/${documentId}`, as(token)))).code).toBe('DOCUMENT_NOT_FOUND');
  });

  it('has no notifications, watchlists or devices, and no community profile', async () => {
    const token = await newCustomerToken();
    expect((await client.get('/notifications', as(token))).data).toMatchObject({ data: [], total: 0, unreadCount: 0 });
    expect((await client.get('/notifications', { ...as(token), query: { page: 2, pageSize: 5 } })).data).toMatchObject({ page: 2, pageSize: 5, total: 0 });
    expect((await client.post('/notifications/read-all', undefined, as(token))).data).toEqual({ updated: 0 });
    expect((await fail(client.post('/notifications/1/read', undefined, as(token)))).code).toBe('NOTIFICATION_NOT_FOUND');
    expect((await client.get('/watchlists', as(token))).data).toEqual({ data: [] });
    expect((await fail(client.delete('/watchlists/1/items/1', as(token)))).code).toBe('WATCHLIST_NOT_FOUND');
    expect((await client.get('/me/devices', as(token))).data).toEqual({ data: [] });
    expect((await fail(client.post('/me/devices/1/revoke', undefined, as(token)))).code).toBe('DEVICE_NOT_FOUND');
    expect((await fail(client.get('/me/profile', as(token)))).code).toBe('PROFILE_NOT_FOUND');
  });

  it('writes into a store shared with the demo customer are refused (a MOCK answer), and nothing of the demo customer changes', async () => {
    const demo = await demoToken();
    const before = JSON.stringify((await client.get('/watchlists', as(demo))).data);
    const token = await newCustomerToken();
    // The Community is no longer gated here (Batch 20c, COM-02): its state is per customer; see communityOwnership.test.js.
    for (const attempt of [
      () => client.post('/watchlists', { name: 'Baru' }, as(token)),
      () => client.post('/watchlists/1/items', { instrumentId: 1 }, as(token)),
    ]) {
      const error = await fail(attempt());
      expect([403, 404]).toContain(error.status);
    }
    expect((await fail(client.post('/watchlists', { name: 'Baru' }, as(token)))).code).toBe('MOCK_NEW_USER_UNSUPPORTED');
    expect(JSON.stringify((await client.get('/watchlists', as(demo))).data)).toBe(before);
    expect((await client.get('/me/profile', as(demo))).status).toBe(200);
  });
});

describe('7-8. switching users and signing out leave no data behind', () => {
  it('each token sees only its own owner, in any order', async () => {
    const demo = await demoToken();
    const fresh = await newCustomerToken();
    for (const [token, count] of [[demo, 1], [fresh, 0], [demo, 1], [fresh, 0]]) expect((await client.get('/accounts', as(token))).data.data).toHaveLength(count);
  });

  it('a second new customer is isolated from the first and from the demo customer', async () => {
    const first = await newCustomerToken('first_one');
    const second = await newCustomerToken('second_one');
    expect((await client.get('/accounts', as(first))).data.data).toEqual([]);
    expect((await client.get('/accounts', as(second))).data.data).toEqual([]);
    expect((await client.get('/me', as(second))).data.username).toBe('second_one');
  });

  it('after signing out, the token of a new customer is never turned into the demo customer\'s data', async () => {
    const token = await newCustomerToken();
    expect((await client.post('/auth/logout', undefined, as(token))).status).toBe(204);
    expect((await client.get('/accounts', as(token))).data.data).toEqual([]);
    expect((await fail(client.get('/me', as(token)))).code).toBe('SESSION_ENDED');
  });

  it('signing in as the demo customer after a new customer shows the demo data only to the demo token', async () => {
    const fresh = await newCustomerToken();
    const demo = await demoToken();
    expect((await client.get('/accounts', as(demo))).data.data).toHaveLength(1);
    expect((await client.get('/accounts', as(fresh))).data.data).toEqual([]);
  });
});

describe('9. unknown ids fail safely', () => {
  it('an id that does not exist or is not an id is a 404 for the new customer, and the demo customer\'s answers are unchanged', async () => {
    const token = await newCustomerToken();
    for (const path of ['/accounts/999999', '/accounts/abc', '/accounts/0/cash', '/orders/999999', '/orders/abc', '/documents/999999/download', '/documents/abc']) {
      expect((await fail(client.get(path, as(token)))).status, path).toBe(404);
    }
    const demo = await demoToken();
    expect((await fail(client.get('/accounts/999999', as(demo)))).status).toBe(404);
  });
});

describe('the gate is only a gate', () => {
  const source = readFileSync(join(import.meta.dirname, 'handlers', 'ownership.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  it('answers an empty list, a not-found or a refusal; it returns no demo data and imports none', () => {
    expect(source).not.toMatch(/from '\.\.\/data|from '\.\.\/(orderPlacement|orderSimulation|watchlistState|notificationState|settingsState|communityState)/);
    expect(source).not.toMatch(/structuredClone|clone\(/);
  });
});
