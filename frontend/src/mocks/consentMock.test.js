// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';
import { MOCK_ONLY_SIGN_IN_PHRASE, MOCK_ONLY_VERIFICATION_CODE } from './auth/credentials.js';
import { resetAuthMock } from './auth/index.js';
import { publishPolicyVersion, resetConsentMock } from './consentState.js';
import { resetScenario, setScenario } from './scenarios.js';

/** The per-user mock of GET and POST /me/consents (Batch 18c). It follows the OpenAPI and the backend rules; the policies are synthetic fixtures, NOT legal text. It is NOT the real backend. */
setupMockServer();
const client = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
const fail = (promise) => promise.then(() => { throw new Error('should have failed'); }, (error) => error);
afterEach(() => { resetScenario(); resetAuthMock(); resetConsentMock(); });

const PASSWORD = 'synthetic-test-password-one';
const as = (token) => ({ headers: { Authorization: `Bearer ${token}` } });
const terms = (list) => list.data.find((item) => item.purposeCode === 'TERMS_ACCEPTANCE');
const ACCEPT = { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' };

async function newToken(username = 'budi.sim_01') {
  await client.post('/auth/register', { username, email: `${username}@example.test`, password: PASSWORD });
  const asked = await client.post('/auth/login', { username, password: PASSWORD, clientType: 'WEB' });
  return (await client.post('/auth/login/verify', { challengeId: asked.data.challengeId, code: MOCK_ONLY_VERIFICATION_CODE })).data.accessToken;
}
const demoToken = async () => (await client.post('/auth/login', { username: 'raka_demo', password: MOCK_ONLY_SIGN_IN_PHRASE, clientType: 'WEB' })).data.accessToken;

describe('GET /me/consents', () => {
  it('a newly registered customer has NO decision on any policy, and the required terms policy is listed', async () => {
    const list = (await client.get('/me/consents', as(await newToken()))).data;
    expect(list.data.length).toBeGreaterThan(0);
    expect(list.data.every((item) => item.status === 'NO_DECISION' && item.permitted === false && item.lastDecision === null)).toBe(true);
    expect(terms(list)).toMatchObject({ policyKind: 'TERMS', version: 1, allowedActions: ['ACCEPT', 'DECLINE'] });
  });

  it('the demo customer keeps the standing of the seed, exactly (terms accepted)', async () => {
    expect(terms((await client.get('/me/consents', as(await demoToken()))).data)).toMatchObject({ status: 'ACCEPTED', permitted: true, lastDecision: { action: 'ACCEPT', version: 1 } });
  });

  it('a request with no token is the demo customer, as before', async () => {
    expect(terms((await client.get('/me/consents')).data).status).toBe('ACCEPTED');
  });

  it('the "empty" scenario of the domain answers a list with no policy (the required policy is unavailable)', async () => {
    setScenario({ name: 'empty', domains: ['settings'] });
    expect((await client.get('/me/consents', as(await newToken()))).data).toEqual({ data: [] });
  });
});

describe('POST /me/consents', () => {
  it('records a decision: 201 with the consent, and the next GET shows it (the read-after-write)', async () => {
    const token = await newToken();
    const answer = await client.post('/me/consents', ACCEPT, as(token));
    expect(answer.status).toBe(201);
    expect(answer.data).toMatchObject({ purposeCode: 'TERMS_ACCEPTANCE', status: 'ACCEPTED', permitted: true, version: 1, lastDecision: { action: 'ACCEPT', version: 1 } });
    expect(terms((await client.get('/me/consents', as(token))).data)).toMatchObject({ status: 'ACCEPTED', permitted: true });
  });

  it('the same decision again is 200 and adds nothing (the event id does not change)', async () => {
    const token = await newToken();
    const first = await client.post('/me/consents', ACCEPT, as(token));
    const again = await client.post('/me/consents', ACCEPT, as(token));
    expect(again.status).toBe(200);
    expect(again.data.lastDecision.consentEventId).toBe(first.data.lastDecision.consentEventId);
  });

  it('the demo customer posting the decision they already have also gets 200', async () => {
    expect((await client.post('/me/consents', ACCEPT, as(await demoToken()))).status).toBe(200);
  });

  it('a decision of one customer never changes another customer or the demo customer', async () => {
    const first = await newToken('first_one');
    const second = await newToken('second_one');
    await client.post('/me/consents', ACCEPT, as(first));
    expect(terms((await client.get('/me/consents', as(second))).data).status).toBe('NO_DECISION');
    expect(terms((await client.get('/me/consents', as(await demoToken()))).data).lastDecision.consentEventId).toBe(1);
  });

  it('an OUTDATED version is 409 POLICY_VERSION_OUTDATED with the current version, and records nothing', async () => {
    const token = await newToken();
    publishPolicyVersion('TERMS_ACCEPTANCE');
    const error = await fail(client.post('/me/consents', ACCEPT, as(token)));
    expect(error).toMatchObject({ status: 409, code: 'POLICY_VERSION_OUTDATED' });
    expect(error.details.values.currentVersion).toBe(2);
    expect(terms((await client.get('/me/consents', as(token))).data)).toMatchObject({ version: 2, status: 'NO_DECISION' });
  });

  it('a decision on an older version becomes OUTDATED when a newer one is published, and must be made again', async () => {
    const token = await newToken();
    await client.post('/me/consents', ACCEPT, as(token));
    publishPolicyVersion('TERMS_ACCEPTANCE');
    expect(terms((await client.get('/me/consents', as(token))).data)).toMatchObject({ status: 'OUTDATED', permitted: false, version: 2 });
    expect((await client.post('/me/consents', { ...ACCEPT, version: 2 }, as(token))).status).toBe(201);
  });

  it('a policy that does not exist is 404 POLICY_NOT_FOUND', async () => {
    expect((await fail(client.post('/me/consents', { purposeCode: 'WONDR_IDENTITY_SHARE', version: 1, action: 'GRANT' }, as(await newToken())))).code).toBe('POLICY_NOT_FOUND');
  });

  it('an action that is not allowed for the kind of policy is 400 CONSENT_ACTION_NOT_ALLOWED', async () => {
    expect((await fail(client.post('/me/consents', { ...ACCEPT, action: 'GRANT' }, as(await newToken())))).code).toBe('CONSENT_ACTION_NOT_ALLOWED');
  });

  it.each([
    ['an extra field', { ...ACCEPT, policyId: 1 }], ['a missing field', { purposeCode: 'TERMS_ACCEPTANCE', action: 'ACCEPT' }], ['an unknown purpose', { ...ACCEPT, purposeCode: 'X' }],
    ['a version of 0', { ...ACCEPT, version: 0 }], ['a version that is text', { ...ACCEPT, version: '1' }], ['an unknown action', { ...ACCEPT, action: 'MAYBE' }], ['an array', [ACCEPT]],
  ])('%s is 400 VALIDATION_FAILED and records nothing', async (_name, body) => {
    const token = await newToken();
    expect(await fail(client.post('/me/consents', body, as(token)))).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    expect(terms((await client.get('/me/consents', as(token))).data).status).toBe('NO_DECISION');
  });

  it('a scenario answers instead and records nothing', async () => {
    const token = await newToken();
    setScenario({ name: 'error', status: 401, domains: ['settings'] });
    expect((await fail(client.post('/me/consents', ACCEPT, as(token)))).status).toBe(401);
    resetScenario();
    expect(terms((await client.get('/me/consents', as(token))).data).status).toBe('NO_DECISION');
  });
});

describe('reset', () => {
  it('resetConsentMock forgets the decisions and the published versions', async () => {
    const token = await newToken();
    await client.post('/me/consents', ACCEPT, as(token));
    publishPolicyVersion('TERMS_ACCEPTANCE');
    resetConsentMock();
    resetAuthMock();
    expect(terms((await client.get('/me/consents', as(await newToken()))).data)).toMatchObject({ version: 1, status: 'NO_DECISION' });
  });
});
