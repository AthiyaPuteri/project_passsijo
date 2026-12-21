// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';
import { MOCK_ONLY_SIGN_IN_PHRASE, MOCK_ONLY_VERIFICATION_CODE } from './auth/credentials.js';
import { resetAuthMock } from './auth/index.js';
import { recordConsentFor } from './consentState.js';
import { approvePendingApplicationFor, expireAssessmentsFor, resetOnboardingMock, setApplicationReview } from './onboardingState.js';
import { resetScenario, setScenario } from './scenarios.js';

/** The per-user mock of the onboarding (Batch 18d): risk assessments, applications and the account an application opens. It follows the OpenAPI and the backend rules; it is NOT the real backend. */
setupMockServer();
const client = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
const fail = (promise) => promise.then(() => { throw new Error('should have failed'); }, (error) => error);
afterEach(() => { resetScenario(); resetAuthMock(); resetOnboardingMock(); });

const PASSWORD = 'synthetic-test-password-one';
const KEY = '5f1c2b8e-8a39-4f4e-9d52-0c8a7a3f9b11';
const KEY_2 = '0d1b6f0c-3a52-4c0e-8d27-0f9e2f7d4a55';
const ANSWERS = { q1: 'B', q2: 'B', q3: 'B', q4: 'B', q5: 'B' };
const as = (token, extra = {}) => ({ headers: { Authorization: `Bearer ${token}`, ...extra } });
const risk = (answers = ANSWERS, questionnaireVersion = 'SIM-RQ-3') => ({ questionnaireVersion, answers });

async function newUser(username = 'budi.sim_01') {
  await client.post('/auth/register', { username, email: `${username}@example.test`, password: PASSWORD });
  const asked = await client.post('/auth/login', { username, password: PASSWORD, clientType: 'WEB' });
  const verified = (await client.post('/auth/login/verify', { challengeId: asked.data.challengeId, code: MOCK_ONLY_VERIFICATION_CODE })).data;
  return { token: verified.accessToken, userId: verified.user.userId, username };
}
const demoToken = async () => (await client.post('/auth/login', { username: 'raka_demo', password: MOCK_ONLY_SIGN_IN_PHRASE, clientType: 'WEB' })).data.accessToken;
/** A customer who may apply: the terms are recorded (the fixture of the TEST, not a default) and a risk assessment is made. */
async function readyUser(username) {
  const user = await newUser(username);
  recordConsentFor(user.userId, { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' });
  await client.post('/risk-assessments', risk(), as(user.token));
  return user;
}
const apply = (token, key = KEY, body = {}) => client.post('/applications', body, as(token, { 'Idempotency-Key': key }));

describe('GET /risk-questionnaire', () => {
  it('gives the version, the validity and the questions with option codes and texts, and NO points', async () => {
    const questionnaire = (await client.get('/risk-questionnaire', as((await newUser()).token))).data;
    expect(questionnaire).toMatchObject({ questionnaireVersion: 'SIM-RQ-3', validityMonths: 12 });
    expect(questionnaire.questions).toHaveLength(5);
    expect(questionnaire.questions[0]).toMatchObject({ id: 'q1', options: [{ code: 'A', text: expect.any(String) }, { code: 'B' }, { code: 'C' }] });
    expect(JSON.stringify(questionnaire)).not.toMatch(/points|score/i);
  });
});

describe('risk assessments', () => {
  it('a new customer has none; the demo customer has one CURRENT', async () => {
    expect((await client.get('/risk-assessments', as((await newUser()).token))).data).toEqual({ data: [] });
    expect((await client.get('/risk-assessments', as(await demoToken()))).data.data[0]).toMatchObject({ status: 'CURRENT', riskBand: 'MODERATE' });
  });

  it('POST scores on the SERVER: 201, the band follows the points (all A conservative, all B moderate, all C aggressive)', async () => {
    const { token } = await newUser();
    expect((await client.post('/risk-assessments', risk({ q1: 'A', q2: 'A', q3: 'A', q4: 'A', q5: 'A' }), as(token))).data).toMatchObject({ status: 'CURRENT', score: 0, riskBand: 'CONSERVATIVE', questionnaireVersion: 'SIM-RQ-3' });
    expect((await client.post('/risk-assessments', risk(), as(token))).data).toMatchObject({ score: 50, riskBand: 'MODERATE' });
    expect((await client.post('/risk-assessments', risk({ q1: 'C', q2: 'C', q3: 'C', q4: 'C', q5: 'C' }), as(token))).data).toMatchObject({ score: 100, riskBand: 'AGGRESSIVE' });
  });

  it('the same answers while the result is current: 200 and the same id; other answers: 201 and the older one is SUPERSEDED', async () => {
    const { token } = await newUser();
    const first = await client.post('/risk-assessments', risk(), as(token));
    const same = await client.post('/risk-assessments', risk(), as(token));
    expect(first.status).toBe(201);
    expect(same.status).toBe(200);
    expect(same.data.assessmentId).toBe(first.data.assessmentId);
    const next = await client.post('/risk-assessments', risk({ ...ANSWERS, q1: 'C' }), as(token));
    expect(next.status).toBe(201);
    expect(next.data.supersedesAssessmentId).toBe(first.data.assessmentId);
    const list = (await client.get('/risk-assessments', as(token))).data.data;
    expect(list.map((item) => item.status)).toEqual(['CURRENT', 'SUPERSEDED']);
  });

  it('an assessment whose validity passed is EXPIRED', async () => {
    const { token, userId } = await newUser();
    await client.post('/risk-assessments', risk(), as(token));
    expireAssessmentsFor(userId);
    expect((await client.get('/risk-assessments', as(token))).data.data[0].status).toBe('EXPIRED');
  });

  it.each([
    ['a missing answer', { q1: 'B', q2: 'B', q3: 'B', q4: 'B' }, 'MISSING'],
    ['an unknown question', { ...ANSWERS, q9: 'A' }, 'UNKNOWN_QUESTION'],
    ['an unknown option', { ...ANSWERS, q1: 'Z' }, 'UNKNOWN_OPTION'],
  ])('%s is 400 VALIDATION_FAILED with the field, and records nothing', async (_name, answers, issue) => {
    const { token } = await newUser();
    const error = await fail(client.post('/risk-assessments', risk(answers), as(token)));
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    expect(error.details.fieldErrors.map((item) => item.issue)).toContain(issue);
    expect((await client.get('/risk-assessments', as(token))).data.data).toEqual([]);
  });

  it('an outdated questionnaire is 409 QUESTIONNAIRE_OUTDATED with the current version', async () => {
    const error = await fail(client.post('/risk-assessments', risk(ANSWERS, 'SIM-RQ-2'), as((await newUser()).token)));
    expect(error).toMatchObject({ status: 409, code: 'QUESTIONNAIRE_OUTDATED' });
    expect(error.details.values.currentVersion).toBe('SIM-RQ-3');
  });

  it.each([['an extra field', { ...risk(), extra: 1 }], ['no answers', { questionnaireVersion: 'SIM-RQ-3' }], ['an answer that is not a code', risk({ ...ANSWERS, q1: 'b' })]])('%s is 400', async (_name, body) => {
    expect((await fail(client.post('/risk-assessments', body, as((await newUser()).token)))).status).toBe(400);
  });

  it('is scoped to its owner: one customer never sees another\'s result', async () => {
    const a = await newUser('first_one');
    const b = await newUser('second_one');
    await client.post('/risk-assessments', risk(), as(a.token));
    expect((await client.get('/risk-assessments', as(b.token))).data.data).toEqual([]);
  });

  it('a staff session is refused (customers only)', async () => {
    const asked = await client.post('/auth/login', { username: 'sinta_ops', password: MOCK_ONLY_SIGN_IN_PHRASE, clientType: 'WEB' });
    const staff = (await client.post('/auth/login/verify', { challengeId: asked.data.challengeId, code: MOCK_ONLY_VERIFICATION_CODE })).data.accessToken;
    expect((await fail(client.post('/risk-assessments', risk(), as(staff)))).code).toBe('CUSTOMERS_ONLY');
  });

  it('survives signing out and in again (the state is the server\'s, not the session\'s)', async () => {
    const first = await newUser();
    await client.post('/risk-assessments', risk(), as(first.token));
    await client.post('/auth/logout', undefined, as(first.token));
    const again = (await client.post('/auth/login', { username: first.username, password: PASSWORD, clientType: 'WEB' })).data.accessToken; // the device is trusted now: no code
    expect((await client.get('/risk-assessments', as(again))).data.data).toHaveLength(1);
  });

  it('a scenario answers instead and records nothing', async () => {
    const { token } = await newUser();
    setScenario({ name: 'error', status: 503, domains: ['accounts'] });
    expect((await fail(client.post('/risk-assessments', risk(), as(token)))).status).toBe(503);
    resetScenario();
    expect((await client.get('/risk-assessments', as(token))).data.data).toEqual([]);
  });
});

describe('POST /applications: the checks, in the backend\'s order', () => {
  it('needs ONE Idempotency-Key that is a UUID (400)', async () => {
    const { token } = await readyUser();
    for (const headers of [{}, { 'Idempotency-Key': 'abc' }]) expect((await fail(client.post('/applications', {}, as(token, headers)))).status).toBe(400);
    expect((await client.get('/accounts', as(token))).data).toEqual({ data: [] });
  });
  it('403 TERMS_NOT_ACCEPTED, then 403 RISK_PROFILE_REQUIRED, then 403 RISK_PROFILE_EXPIRED; none of them opens an account', async () => {
    const user = await newUser();
    expect((await fail(apply(user.token))).code).toBe('TERMS_NOT_ACCEPTED');
    recordConsentFor(user.userId, { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' });
    expect((await fail(apply(user.token))).code).toBe('RISK_PROFILE_REQUIRED');
    await client.post('/risk-assessments', risk(), as(user.token));
    expireAssessmentsFor(user.userId);
    expect((await fail(apply(user.token))).code).toBe('RISK_PROFILE_EXPIRED');
    expect((await client.get('/accounts', as(user.token))).data).toEqual({ data: [] });
  });
  it('a 403 is NOT stored for the key: the same key works after the customer fixed the cause', async () => {
    const user = await newUser();
    recordConsentFor(user.userId, { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' });
    expect((await fail(apply(user.token))).code).toBe('RISK_PROFILE_REQUIRED');
    await client.post('/risk-assessments', risk(), as(user.token));
    expect((await apply(user.token)).status).toBe(201);
  });
  it('the body is {} or { accountLabel } of 1 to 80 characters (400 otherwise)', async () => {
    const { token } = await readyUser();
    for (const body of [{ accountLabel: '' }, { accountLabel: 'x'.repeat(81) }, { mode: 'PAPER' }, { startingCash: '1.00' }]) expect((await fail(apply(token, KEY, body))).status).toBe(400);
  });
});

describe('POST /applications: success opens the customer\'s OWN account', () => {
  it('201 with the application APPROVED, its account and the starting cash the SERVER holds, a Location, and no replay marker', async () => {
    const { token } = await readyUser();
    const answer = await apply(token, KEY, { accountLabel: 'Akun Latihan' });
    expect(answer.status).toBe(201);
    expect(answer.headers.get('idempotency-replayed')).toBeNull();
    expect(answer.headers.get('location')).toMatch(/\/applications\/\d+$/);
    expect(answer.data).toMatchObject({ status: 'APPROVED', mode: 'DEMO', riskAssessment: { riskBand: 'MODERATE', questionnaireVersion: 'SIM-RQ-3' }, account: { label: 'Akun Latihan', mode: 'PAPER', currency: 'IDR', status: 'ACTIVE', startingCash: '100000000.00', activeRun: { runNumber: 1 } } });
    expect(answer.data.accountId).toBe(answer.data.account.accountId);
  });
  it('the default label is "Akun Simulasi"', async () => {
    const { token } = await readyUser();
    expect((await apply(token)).data.account.label).toBe('Akun Simulasi');
  });
  it('the account is the customer\'s: GET /accounts lists it, with its detail, cash, positions, performance, orders and documents (a fresh run)', async () => {
    const { token } = await readyUser();
    const created = (await apply(token)).data;
    const accountId = created.accountId;
    const list = (await client.get('/accounts', as(token))).data.data;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ accountId, activeRun: { paperRunId: created.account.activeRun.paperRunId, runNumber: 1 } });
    expect((await client.get(`/accounts/${accountId}`, as(token))).data.runs).toHaveLength(1);
    const cash = (await client.get(`/accounts/${accountId}/cash`, as(token))).data;
    expect(cash).toMatchObject({ accountId, settledCash: '100000000.00', buyingPower: '100000000.00', runStatus: 'ACTIVE', reservedForBuyOrders: '0.00' });
    expect((await client.get(`/accounts/${accountId}/positions`, as(token))).data).toMatchObject({ accountId, data: [] });
    expect((await client.get(`/accounts/${accountId}/performance`, as(token))).data).toMatchObject({ totalEquity: '100000000.00', marketValue: '0.00', holdings: [] });
    expect((await client.get('/orders', { ...as(token), query: { accountId } })).data).toMatchObject({ data: [], total: 0 });
    expect((await client.get(`/accounts/${accountId}/documents`, as(token))).data).toMatchObject({ data: [], total: 0 });
    expect((await fail(client.get(`/accounts/${accountId}/cash`, { ...as(token), query: { paperRunId: 999 } }))).code).toBe('PAPER_RUN_NOT_FOUND');
  });
  it('lists the application, newest first, and one application with its history', async () => {
    const { token } = await readyUser();
    const created = (await apply(token)).data;
    expect((await client.get('/applications', as(token))).data.data[0]).toMatchObject({ applicationId: created.applicationId, status: 'APPROVED' });
    const one = (await client.get(`/applications/${created.applicationId}`, as(token))).data;
    expect(one.events.map((event) => event.eventType)).toContain('APPROVED');
  });
  it('the demo customer keeps the demo account: it is not changed, and the new customer\'s account is not the demo\'s', async () => {
    const { token } = await readyUser();
    const created = (await apply(token)).data;
    const demo = (await client.get('/accounts', as(await demoToken()))).data.data;
    expect(demo).toHaveLength(1);
    expect(demo[0].accountId).toBe(1);
    expect(created.accountId).not.toBe(1);
  });
});

describe('idempotency', () => {
  it('the same key and body replays the first answer (Idempotency-Replayed) and opens NO second account', async () => {
    const { token } = await readyUser();
    const first = await apply(token);
    const replay = await apply(token);
    expect(replay.status).toBe(201);
    expect(replay.headers.get('idempotency-replayed')).toBe('true');
    expect(replay.data).toEqual(first.data);
    expect((await client.get('/accounts', as(token))).data.data).toHaveLength(1);
    expect((await client.get('/applications', as(token))).data.data).toHaveLength(1);
  });
  it('the same key with another body is 409 IDEMPOTENCY_KEY_REUSED', async () => {
    const { token } = await readyUser();
    await apply(token, KEY, {});
    expect((await fail(apply(token, KEY, { accountLabel: 'Lain' }))).code).toBe('IDEMPOTENCY_KEY_REUSED');
  });
  it('another key after the account exists is 409 ACCOUNT_ALREADY_EXISTS (no duplicate)', async () => {
    const { token } = await readyUser();
    await apply(token);
    expect((await fail(apply(token, KEY_2))).code).toBe('ACCOUNT_ALREADY_EXISTS');
    expect((await client.get('/accounts', as(token))).data.data).toHaveLength(1);
  });
  it('the demo customer, who has an account, cannot open another: 409 ACCOUNT_ALREADY_EXISTS', async () => {
    expect((await fail(apply(await demoToken()))).code).toBe('ACCOUNT_ALREADY_EXISTS');
  });
});

describe('ownership', () => {
  it('customer A\'s account, application and assessments are invisible to customer B and to the demo customer', async () => {
    const a = await readyUser('first_one');
    const created = (await apply(a.token)).data;
    const b = await newUser('second_one');
    for (const path of [`/accounts/${created.accountId}`, `/accounts/${created.accountId}/cash`, `/accounts/${created.accountId}/positions`, `/accounts/${created.accountId}/performance`, `/accounts/${created.accountId}/documents`]) {
      expect((await fail(client.get(path, as(b.token)))).status, path).toBe(404);
      expect((await fail(client.get(path, as(await demoToken())))).status, path).toBe(404);
    }
    expect((await client.get('/accounts', as(b.token))).data).toEqual({ data: [] });
    expect((await client.get('/applications', as(b.token))).data).toEqual({ data: [] });
    expect((await fail(client.get(`/applications/${created.applicationId}`, as(b.token)))).code).toBe('APPLICATION_NOT_FOUND');
    expect((await fail(client.get('/orders', { ...as(b.token), query: { accountId: created.accountId } }))).status).toBe(404);
  });
  it('customer A cannot read the demo account (id 1) even after having an account', async () => {
    const { token } = await readyUser();
    await apply(token);
    expect((await fail(client.get('/accounts/1/cash', as(token)))).status).toBe(404);
    expect((await fail(client.get('/accounts/1', as(token)))).status).toBe(404);
  });
  it('the new account survives signing out and in again, and a stale token still sees nothing of the demo', async () => {
    const user = await readyUser();
    const created = (await apply(user.token)).data;
    await client.post('/auth/logout', undefined, as(user.token));
    expect((await client.get('/accounts', as(user.token))).data.data.map((item) => item.accountId)).toEqual([created.accountId]);
    const again = (await client.post('/auth/login', { username: user.username, password: PASSWORD, clientType: 'WEB' })).data.accessToken; // the device is trusted now: no code
    expect((await client.get('/accounts', as(again))).data.data[0].accountId).toBe(created.accountId);
  });
  it('trading on the synthetic account is refused as a MOCK limit (403), never simulated, and never against the demo data', async () => {
    const { token } = await readyUser();
    const created = (await apply(token)).data;
    expect((await fail(client.post('/orders', { accountId: created.accountId }, as(token, { 'Idempotency-Key': KEY_2 })))).code).toBe('MOCK_NEW_USER_UNSUPPORTED');
  });
});

describe('an application that is not decided yet (a test hook; the backend approves at once)', () => {
  it('is UNDER_REVIEW with NO account; GET /accounts stays empty until it is approved', async () => {
    const user = await readyUser();
    setApplicationReview(true);
    const answer = await apply(user.token);
    expect(answer.data).toMatchObject({ status: 'UNDER_REVIEW', accountId: null });
    expect(answer.data.account).toBeUndefined();
    expect((await client.get('/accounts', as(user.token))).data).toEqual({ data: [] });
    setApplicationReview(false);
    expect(approvePendingApplicationFor(user.userId)).toBe(answer.data.applicationId);
    expect((await client.get('/applications', as(user.token))).data.data[0]).toMatchObject({ status: 'APPROVED' });
    expect((await client.get('/accounts', as(user.token))).data.data).toHaveLength(1);
  });
});

describe('reset and scenarios', () => {
  it('resetOnboardingMock forgets assessments, applications and accounts', async () => {
    const { token } = await readyUser();
    await apply(token);
    resetOnboardingMock();
    resetAuthMock();
    const again = await newUser();
    expect((await client.get('/applications', as(again.token))).data).toEqual({ data: [] });
    expect((await client.get('/accounts', as(again.token))).data).toEqual({ data: [] });
  });
  it('an error scenario on the application answers instead and opens nothing', async () => {
    const { token } = await readyUser();
    setScenario({ name: 'error', status: 503, domains: ['accounts'] });
    expect((await fail(apply(token))).status).toBe(503);
    resetScenario();
    expect((await client.get('/accounts', as(token))).data).toEqual({ data: [] });
  });
});
