// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';
import { MOCK_ONLY_SIGN_IN_PHRASE, MOCK_ONLY_VERIFICATION_CODE } from './auth/credentials.js';
import { authClock, resetAuthMock } from './auth/index.js';
import { recordConsentFor } from './consentState.js';
import { resetOnboardingMock } from './onboardingState.js';
import { resetScenario } from './scenarios.js';

/**
 * Batch 18e: the OWNERSHIP MATRIX of the mock. Who may read what, for every kind of caller. It DOCUMENTS the behaviour of the MOCK (it is not the real backend) and keeps the limits visible instead of claiming them solved:
 *
 *   registered customer A / B   isolated: owns only what its own application opened; nothing of the demo customer or of another customer
 *   demo customer               the demo dataset
 *   legacy fixture user, no token, a token the mock never issued   the demo dataset (A40: documented LEGACY limitation, needed by older tests; it exposes DEMO data only, never another customer's)
 *   a token that expired        still the caller it names: a registered customer stays isolated (never turned into the demo customer); business handlers do not answer 401 (legacy, A23)
 */
setupMockServer();
const client = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
afterEach(() => { resetScenario(); resetAuthMock(); resetOnboardingMock(); });

const PASSWORD = 'synthetic-test-password-one';
const KEY = '5f1c2b8e-8a39-4f4e-9d52-0c8a7a3f9b11';
const ANSWERS = { q1: 'B', q2: 'B', q3: 'B', q4: 'B', q5: 'B' };
const as = (token) => (token === null ? {} : { headers: { Authorization: `Bearer ${token}` } });
const status = async (promise) => promise.then((answer) => answer.status, (error) => error.status ?? 'network');
const get = (path, token, query) => client.get(path, { ...as(token), ...(query ? { query } : {}) });

async function registered(username) {
  await client.post('/auth/register', { username, email: `${username}@example.test`, password: PASSWORD });
  const asked = await client.post('/auth/login', { username, password: PASSWORD, clientType: 'WEB' });
  const verified = (await client.post('/auth/login/verify', { challengeId: asked.data.challengeId, code: MOCK_ONLY_VERIFICATION_CODE })).data;
  return { token: verified.accessToken, userId: verified.user.userId };
}
async function withAccount(username) {
  const user = await registered(username);
  recordConsentFor(user.userId, { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' }); // a fixture of the TEST
  await client.post('/risk-assessments', { questionnaireVersion: 'SIM-RQ-3', answers: ANSWERS }, as(user.token));
  const created = (await client.post('/applications', {}, { headers: { Authorization: `Bearer ${user.token}`, 'Idempotency-Key': KEY } })).data;
  return { ...user, accountId: created.accountId, applicationId: created.applicationId };
}

/** What a caller sees, as a small summary, about A's data and the demo data. */
async function view(token, { a, demoDocumentId }) {
  const accounts = (await get('/accounts', token)).data.data.map((item) => item.accountId);
  return {
    accounts,
    detailOfA: await status(get(`/accounts/${a.accountId}`, token)),
    cashOfA: await status(get(`/accounts/${a.accountId}/cash`, token)),
    detailOfDemo: await status(get('/accounts/1', token)),
    cashOfDemo: await status(get('/accounts/1/cash', token)),
    ordersOfA: await status(get('/orders', token, { accountId: a.accountId })),
    ordersOfDemo: await status(get('/orders', token, { accountId: 1 })),
    documentsOfA: await status(get(`/accounts/${a.accountId}/documents`, token)),
    downloadDemoDocument: await status(get(`/documents/${demoDocumentId}/download`, token)),
    applications: (await get('/applications', token)).data.data.map((item) => item.applicationId),
    applicationOfA: await status(get(`/applications/${a.applicationId}`, token)),
    assessments: (await get('/risk-assessments', token)).data.data.length,
    notifications: (await get('/notifications', token)).data.total,
    devices: (await get('/me/devices', token)).data.data.length,
  };
}

describe('the ownership matrix of the mock', () => {
  it('registered A, registered B, the demo customer, legacy callers and expired tokens', async () => {
    const a = await withAccount('first_one');
    const b = await registered('second_one');
    const demoToken = (await client.post('/auth/login', { username: 'raka_demo', password: MOCK_ONLY_SIGN_IN_PHRASE, clientType: 'WEB' })).data.accessToken;
    const legacyAsked = await client.post('/auth/login', { username: 'pengguna_baru', password: MOCK_ONLY_SIGN_IN_PHRASE, clientType: 'WEB' });
    const legacyToken = (await client.post('/auth/login/verify', { challengeId: legacyAsked.data.challengeId, code: MOCK_ONLY_VERIFICATION_CODE })).data.accessToken;
    const demoDocumentId = (await get('/accounts/1/documents', demoToken)).data.data.find((item) => item.status === 'GENERATED').documentId;
    const context = { a, demoDocumentId };

    const demo = await view(demoToken, context);
    expect(demo).toMatchObject({ accounts: [1], detailOfA: 404, cashOfA: 404, detailOfDemo: 200, cashOfDemo: 200, ordersOfA: 404, ordersOfDemo: 200, documentsOfA: 404, downloadDemoDocument: 200, applications: [1], applicationOfA: 404 });
    expect(demo.assessments).toBe(1);

    // A: its own account and application, nothing of the demo customer
    expect(await view(a.token, context)).toMatchObject({ accounts: [a.accountId], detailOfA: 200, cashOfA: 200, detailOfDemo: 404, cashOfDemo: 404, ordersOfA: 200, ordersOfDemo: 404, documentsOfA: 200, downloadDemoDocument: 404, applications: [a.applicationId], applicationOfA: 200, assessments: 1, notifications: 0, devices: 0 });

    // B: nothing of A's, nothing of the demo customer
    expect(await view(b.token, context)).toMatchObject({ accounts: [], detailOfA: 404, cashOfA: 404, detailOfDemo: 404, cashOfDemo: 404, ordersOfA: 404, ordersOfDemo: 404, documentsOfA: 404, downloadDemoDocument: 404, applications: [], applicationOfA: 404, assessments: 0, notifications: 0, devices: 0 });

    // LEGACY callers get the DEMO dataset (documented limitation A40), and never A's or B's data
    for (const [name, token] of [['a fixture user', legacyToken], ['no token', null], ['a token the mock never issued', 'test-only-token']]) {
      const seen = await view(token, context);
      expect(seen, name).toMatchObject({ accounts: [1], detailOfA: 404, cashOfA: 404, detailOfDemo: 200, ordersOfA: 404, documentsOfA: 404, applicationOfA: 404 });
      expect(seen.accounts, name).not.toContain(a.accountId);
      expect(seen.applications, name).not.toContain(a.applicationId);
    }

    // EXPIRED tokens: still the caller they name. A stays isolated; the demo customer keeps the demo data; nobody gets another's data
    authClock.advance(2 * 60 * 60 * 1000);
    expect(await view(a.token, context)).toMatchObject({ accounts: [a.accountId], detailOfDemo: 404, cashOfDemo: 404, downloadDemoDocument: 404, ordersOfDemo: 404 });
    expect(await view(b.token, context)).toMatchObject({ accounts: [], detailOfA: 404, detailOfDemo: 404, applications: [] });
    expect(await view(demoToken, context)).toMatchObject({ accounts: [1], detailOfA: 404, applicationOfA: 404 });
  });

  it('writes: an isolated customer can not write into the shared demo state, and an unknown or missing token can not change the demo customer\'s data either (they are refused, or they do their own harmless thing)', async () => {
    const a = await withAccount('first_one');
    const before = JSON.stringify((await get('/watchlists', null)).data);
    // The Community is no longer gated here (Batch 20c, COM-02): its state is per customer; see communityOwnership.test.js.
    for (const attempt of [
      () => client.post('/watchlists', { name: 'Baru' }, as(a.token)),
      () => client.post('/watchlists/1/items', { instrumentId: 1 }, as(a.token)),
      () => client.post('/orders', { accountId: 1 }, { headers: { Authorization: `Bearer ${a.token}`, 'Idempotency-Key': '0d1b6f0c-3a52-4c0e-8d27-0f9e2f7d4a55' } }),
      () => client.post(`/me/devices/1/revoke`, undefined, as(a.token)),
    ]) {
      expect([403, 404]).toContain(await status(attempt()));
    }
    expect(JSON.stringify((await get('/watchlists', null)).data)).toBe(before);
    expect((await get('/me/devices', null)).data.data).toHaveLength(4);
  });

  it('consents are per caller: A\'s decision is invisible to B and to the demo customer', async () => {
    const a = await withAccount('first_one');
    const b = await registered('second_one');
    const terms = (token) => get('/me/consents', token).then((answer) => answer.data.data.find((item) => item.purposeCode === 'TERMS_ACCEPTANCE'));
    expect((await terms(a.token)).permitted).toBe(true);
    expect((await terms(b.token)).permitted).toBe(false);
    expect((await terms(null)).lastDecision.consentEventId).toBe(1);
  });

  it('the applications of one customer can not be read by id by another (404 APPLICATION_NOT_FOUND), and a second application cannot be made for another\'s account', async () => {
    const a = await withAccount('first_one');
    const b = await registered('second_one');
    expect((await client.get(`/applications/${a.applicationId}`, as(b.token)).catch((error) => error)).code).toBe('APPLICATION_NOT_FOUND');
    expect((await client.post('/applications', {}, { headers: { Authorization: `Bearer ${a.token}`, 'Idempotency-Key': '0d1b6f0c-3a52-4c0e-8d27-0f9e2f7d4a55' } }).catch((error) => error)).code).toBe('ACCOUNT_ALREADY_EXISTS');
  });
});
