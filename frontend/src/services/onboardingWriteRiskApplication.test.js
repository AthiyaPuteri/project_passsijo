// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from './appError.js';
import { ONBOARDING_WRITE_OPERATIONS } from './onboardingWritePolicy.js';
import { createOnboardingWriteApi } from './onboardingWriteApi.js';
import { createOnboardingWriteTransport } from './onboardingWriteTransport.js';

/** Batch 18d: the risk assessment and the application on the onboarding write transport and API. Fixtures are synthetic. */
const KEY = '5f1c2b8e-8a39-4f4e-9d52-0c8a7a3f9b11';
const OTHER_KEY = '0d1b6f0c-3a52-4c0e-8d27-0f9e2f7d4a55';
const answers = { q1: 'B', q2: 'B', q3: 'C', q4: 'A', q5: 'B' };
const riskBody = { questionnaireVersion: 'SIM-RQ-3', answers };
const assessment = (over = {}) => ({ assessmentId: 11, questionnaireVersion: 'SIM-RQ-3', scoringVersion: 'SIM-RS-3', answers, score: 55, riskBand: 'MODERATE', completedAt: '2026-12-18T03:00:00Z', validUntil: '2027-12-18T03:00:00Z', status: 'CURRENT', supersedesAssessmentId: null, ...over });
const account = (over = {}) => ({ accountId: 31, label: 'Akun Simulasi', mode: 'PAPER', currency: 'IDR', status: 'ACTIVE', createdAt: '2026-12-18T03:00:00Z', activeRun: { paperRunId: 41, runNumber: 1, startedAt: '2026-12-18T03:00:00Z', rulesVersion: 'SIM-RULES-1.2', cashAvailabilityPolicy: 'SETTLED_ONLY' }, ...over });
const application = (over = {}) => ({ applicationId: 21, applicationNumber: 'APP-20261218-ABC123', mode: 'DEMO', status: 'APPROVED', submittedAt: '2026-12-18T03:00:00Z', decisionAt: '2026-12-18T03:00:00Z', decisionReason: 'SERVER TEXT', accountId: 31, createdAt: '2026-12-18T03:00:00Z', riskAssessment: { assessmentId: 11, riskBand: 'MODERATE', questionnaireVersion: 'SIM-RQ-3' }, ...over });
const created = (data = { ...application(), account: { ...account(), startingCash: '100000000.00' } }, status = 201) => ({ data, status, headers: new Headers(), requestId: 'r' });
const failure = async (promise) => promise.then(() => { throw new Error('should have failed'); }, (error) => error);
const uncertain = (code = ERROR_CODES.REQUEST_TIMEOUT) => new AppError('x', { code, outcomeUncertain: true });

function setup({ post, auth, lists = {} } = {}) {
  const state = { status: 'authenticated', generation: 3, ...auth };
  const transport = { post: vi.fn(post ?? (async () => created())) };
  const writeTransport = createOnboardingWriteTransport({ transport, getAuth: () => state });
  const listRiskAssessments = vi.fn(lists.risk ?? (async () => [assessment()]));
  const listApplications = vi.fn(lists.applications ?? (async () => [application()]));
  const listAccounts = vi.fn(lists.accounts ?? (async () => [account()]));
  const api = createOnboardingWriteApi({ writeTransport, listConsents: async () => [], listRiskAssessments, listApplications, listAccounts });
  return { state, transport, writeTransport, api, listRiskAssessments, listApplications, listAccounts };
}

describe('the policy bodies', () => {
  const [, risk, app] = ONBOARDING_WRITE_OPERATIONS;
  it('a risk body is exactly a version and answers that are option codes of question ids', () => {
    expect(risk.validBody(riskBody)).toBe(true);
    for (const bad of [{ ...riskBody, extra: 1 }, { questionnaireVersion: 'V' }, { ...riskBody, answers: {} }, { ...riskBody, answers: { q1: 'b' } }, { ...riskBody, answers: { q1: 'BB' } }, { ...riskBody, answers: { 'q 1': 'A' } }, { ...riskBody, questionnaireVersion: '' }, { ...riskBody, questionnaireVersion: 'x'.repeat(31) }, { ...riskBody, answers: [] }, null, undefined, []]) {
      expect(risk.validBody(bad)).toBe(false);
    }
  });
  it('an application body is {} or { accountLabel } of 1 to 80 characters, nothing else', () => {
    expect(app.validBody({})).toBe(true);
    expect(app.validBody({ accountLabel: 'Akun Simulasi' })).toBe(true);
    expect(app.validBody({ accountLabel: 'x'.repeat(80) })).toBe(true);
    for (const bad of [{ accountLabel: '' }, { accountLabel: '   ' }, { accountLabel: 'x'.repeat(81) }, { accountLabel: 1 }, { accountLabel: 'A', mode: 'PAPER' }, { startingCash: '1.00' }, { riskAssessmentId: 11 }, null, undefined, []]) {
      expect(app.validBody(bad)).toBe(false);
    }
  });
});

describe('POST /risk-assessments on the transport', () => {
  it('sends ONE bearer POST with the generation, replay never, and NO header', async () => {
    const { transport, writeTransport } = setup({ post: async () => created(assessment()) });
    const result = await writeTransport.request('POST', '/risk-assessments', { body: riskBody, generation: 3 });
    expect(transport.post).toHaveBeenCalledTimes(1);
    expect(transport.post).toHaveBeenCalledWith('/risk-assessments', riskBody, { auth: 'bearer', replay: 'never', generation: 3 });
    expect(result).toMatchObject({ operation: 'submitRiskAssessment', status: 201, data: { assessmentId: 11, riskBand: 'MODERATE', status: 'CURRENT' } });
  });
  it('accepts 200 (the same answers are my current result)', async () => {
    const { writeTransport } = setup({ post: async () => created(assessment(), 200) });
    expect((await writeTransport.request('POST', '/risk-assessments', { body: riskBody, generation: 3 })).status).toBe(200);
  });
  it('REFUSES an Idempotency-Key (the contract has none for this operation) and any header', async () => {
    const { transport, writeTransport } = setup();
    for (const extra of [{ idempotencyKey: KEY }, { headers: { 'Idempotency-Key': KEY } }]) {
      expect(await failure(writeTransport.request('POST', '/risk-assessments', { body: riskBody, generation: 3, ...extra }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    }
    expect(transport.post).not.toHaveBeenCalled();
  });
  it.each([
    ['another questionnaire', created(assessment({ questionnaireVersion: 'SIM-RQ-9' }))],
    ['other answers', created(assessment({ answers: { ...answers, q1: 'A' } }))],
    ['fewer answers', created(assessment({ answers: { q1: 'B' } }))],
    ['a result that is not current', created(assessment({ status: 'SUPERSEDED' }))],
    ['an unknown band', created(assessment({ riskBand: 'WILD' }))],
    ['no id', created(assessment({ assessmentId: 0 }))],
    ['text', created('Created')],
    ['status 204', { data: null, status: 204 }],
  ])('an answer with %s is uncertain (the server may have recorded it)', async (_name, bad) => {
    const { writeTransport } = setup({ post: async () => bad });
    expect(await failure(writeTransport.request('POST', '/risk-assessments', { body: riskBody, generation: 3 }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
  });
});

describe('POST /applications on the transport', () => {
  it('sends ONE bearer POST with exactly ONE Idempotency-Key, replay never', async () => {
    const { transport, writeTransport } = setup();
    const result = await writeTransport.request('POST', '/applications', { body: {}, idempotencyKey: KEY, generation: 3 });
    expect(transport.post).toHaveBeenCalledTimes(1);
    expect(transport.post).toHaveBeenCalledWith('/applications', {}, { auth: 'bearer', replay: 'never', generation: 3, headers: { 'Idempotency-Key': KEY } });
    expect(result).toMatchObject({ operation: 'submitApplication', status: 201, data: { applicationId: 21, status: 'APPROVED', accountId: 31, account: { accountId: 31, startingCash: '100000000.00' } } });
    expect(JSON.stringify(result)).not.toContain('SERVER TEXT'); // the server's free text is not kept
  });
  it('REQUIRES a key: none, an empty one, a non-UUID, a number or two keys are refused and nothing is sent', async () => {
    const { transport, writeTransport } = setup();
    for (const idempotencyKey of [undefined, '', 'abc', '5f1c2b8e', 12, null, `${KEY},${OTHER_KEY}`, ` ${KEY}`, [KEY]]) {
      expect(await failure(writeTransport.request('POST', '/applications', { body: {}, idempotencyKey, generation: 3 }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    }
    expect(transport.post).not.toHaveBeenCalled();
  });
  it('refuses any other header, option or body, and sends nothing', async () => {
    const { transport, writeTransport } = setup();
    for (const extra of [{ headers: { Authorization: 'Bearer x' } }, { auth: 'none' }, { replay: 'safe' }, { query: { a: 1 } }, { body: { accountLabel: '' } }, { body: { mode: 'PAPER' } }]) {
      expect(await failure(writeTransport.request('POST', '/applications', { body: {}, idempotencyKey: KEY, generation: 3, ...extra }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    }
    expect(transport.post).not.toHaveBeenCalled();
  });
  it('a key on a path that is not an application is refused (the consent takes none)', async () => {
    const { transport, writeTransport } = setup();
    const body = { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' };
    expect(await failure(writeTransport.request('POST', '/me/consents', { body, idempotencyKey: KEY, generation: 3 }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(await failure(writeTransport.request('POST', '/orders', { body: {}, idempotencyKey: KEY, generation: 3 }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(transport.post).not.toHaveBeenCalled();
  });
  it('the same call with the same key while one is on the wire shares ONE request', async () => {
    const gate = Promise.withResolvers();
    const { transport, writeTransport } = setup({ post: () => gate.promise });
    const first = writeTransport.request('POST', '/applications', { body: {}, idempotencyKey: KEY, generation: 3 });
    const second = writeTransport.request('POST', '/applications', { body: {}, idempotencyKey: KEY, generation: 3 });
    gate.resolve(created());
    await Promise.all([first, second]);
    expect(transport.post).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['an approved application with no account', created({ ...application(), accountId: null })],
    ['an account that is not the application\'s', created({ ...application(), account: { ...account({ accountId: 99 }), startingCash: '1.00' } })],
    ['a starting cash that is not an exact amount', created({ ...application(), account: { ...account(), startingCash: '100000000' } })],
    ['an unknown status', created({ ...application(), status: 'DONE' })],
    ['no number', created({ ...application(), applicationNumber: '' })],
    ['status 200', created(undefined, 200)],
    ['text', created('Created')],
  ])('an answer with %s is uncertain', async (_name, bad) => {
    const { writeTransport } = setup({ post: async () => bad });
    expect(await failure(writeTransport.request('POST', '/applications', { body: {}, idempotencyKey: KEY, generation: 3 }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
  });
  it('a session that changed discards the answer, and before the call refuses it', async () => {
    const gate = Promise.withResolvers();
    const { state, transport, writeTransport } = setup({ post: () => gate.promise });
    const call = writeTransport.request('POST', '/applications', { body: {}, idempotencyKey: KEY, generation: 3 });
    state.generation = 4;
    gate.resolve(created());
    expect(await failure(call)).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: true });
    expect(await failure(writeTransport.request('POST', '/applications', { body: {}, idempotencyKey: KEY, generation: 3 }))).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: false });
    expect(transport.post).toHaveBeenCalledTimes(1);
  });
});

describe('the risk write API', () => {
  it('POST then a read-back that shows a CURRENT result with these answers: recorded and verified (the server scored it)', async () => {
    const { api, transport, listRiskAssessments } = setup({ post: async () => created(assessment()) });
    const result = await api.submitRiskAssessment({ ...riskBody, generation: 3 });
    expect(result).toMatchObject({ outcome: 'recorded', verified: true, assessment: { riskBand: 'MODERATE', score: 55 } });
    expect(transport.post).toHaveBeenCalledTimes(1);
    expect(listRiskAssessments).toHaveBeenCalledTimes(1);
  });
  it('the same current answers (200) are verified the same way', async () => {
    const { api } = setup({ post: async () => created(assessment(), 200) });
    expect((await api.submitRiskAssessment({ ...riskBody, generation: 3 })).outcome).toBe('recorded');
  });
  it('a read-back that does not show it is a MISMATCH, never "recorded"', async () => {
    const { api } = setup({ post: async () => created(assessment()), lists: { risk: async () => [assessment({ answers: { ...answers, q1: 'A' } })] } });
    expect(await api.submitRiskAssessment({ ...riskBody, generation: 3 })).toMatchObject({ outcome: 'mismatch', verified: false });
    const empty = setup({ post: async () => created(assessment()), lists: { risk: async () => [] } });
    expect(await empty.api.submitRiskAssessment({ ...riskBody, generation: 3 })).toMatchObject({ outcome: 'mismatch', assessment: null });
  });
  it('a result that is EXPIRED in the read-back does not count as recorded', async () => {
    const { api } = setup({ post: async () => created(assessment()), lists: { risk: async () => [assessment({ status: 'EXPIRED' })] } });
    expect((await api.submitRiskAssessment({ ...riskBody, generation: 3 })).outcome).toBe('mismatch');
  });
  it('a failed read-back after an answered POST is "recorded-unverified"', async () => {
    const { api } = setup({ post: async () => created(assessment()), lists: { risk: async () => { throw new AppError('x', { status: 503, code: 'DATABASE_BUSY' }); } } });
    expect(await api.submitRiskAssessment({ ...riskBody, generation: 3 })).toMatchObject({ outcome: 'recorded-unverified', verified: false });
  });
  it('an uncertain POST is read back: shown = recorded-after-uncertain; not shown = the ORIGINAL uncertain error; still ONE POST', async () => {
    const shown = setup({ post: async () => { throw uncertain(); } });
    expect(await shown.api.submitRiskAssessment({ ...riskBody, generation: 3 })).toMatchObject({ outcome: 'recorded-after-uncertain', verified: true });
    const original = uncertain(ERROR_CODES.NETWORK_ERROR);
    const hidden = setup({ post: async () => { throw original; }, lists: { risk: async () => [] } });
    expect(await failure(hidden.api.submitRiskAssessment({ ...riskBody, generation: 3 }))).toBe(original);
    expect(hidden.transport.post).toHaveBeenCalledTimes(1);
  });
  it('a 5xx on the risk write is uncertain too: the read-back decides, not "failed"', async () => {
    const { api } = setup({ post: async () => { throw new AppError('x', { status: 503, code: 'DATABASE_BUSY' }); } });
    expect(await api.submitRiskAssessment({ ...riskBody, generation: 3 })).toMatchObject({ outcome: 'recorded-after-uncertain', verified: true });
  });
  it.each([
    ['409 QUESTIONNAIRE_OUTDATED', new AppError('x', { status: 409, code: 'QUESTIONNAIRE_OUTDATED' })],
    ['400 VALIDATION_FAILED', new AppError('x', { status: 400, code: 'VALIDATION_FAILED' })],
    ['403 CUSTOMERS_ONLY', new AppError('x', { status: 403, code: 'CUSTOMERS_ONLY' })],
    ['401', new AppError('x', { status: 401, code: 'SESSION_EXPIRED' })],
  ])('%s is rethrown, nothing is read back, nothing is sent twice', async (_name, error) => {
    const { api, transport, listRiskAssessments } = setup({ post: async () => { throw error; } });
    expect(await failure(api.submitRiskAssessment({ ...riskBody, generation: 3 }))).toBe(error);
    expect(transport.post).toHaveBeenCalledTimes(1);
    expect(listRiskAssessments).not.toHaveBeenCalled();
  });
  it('a session change during the read-back discards the result; checkRiskAssessment reads only', async () => {
    const { api, state, transport } = setup({ lists: { risk: async () => { return [assessment()]; } } });
    state.status = 'anonymous';
    expect(await failure(api.submitRiskAssessment({ ...riskBody, generation: 3 }))).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
    state.status = 'authenticated';
    expect((await api.checkRiskAssessment({ generation: 3 })).assessments).toHaveLength(1);
    expect(transport.post).not.toHaveBeenCalled();
  });
});

describe('the application write API (reconciliation by GET, never by a second POST)', () => {
  const submit = (api, over = {}) => api.submitApplication({ idempotencyKey: KEY, generation: 3, ...over });

  it('201 and the lists show the application APPROVED with a readable account: confirmed', async () => {
    const { api, transport, listApplications, listAccounts } = setup();
    const result = await submit(api);
    expect(result).toMatchObject({ outcome: 'confirmed', verified: true, application: { applicationId: 21, status: 'APPROVED' }, account: { accountId: 31, activeRun: { runNumber: 1 } } });
    expect(transport.post).toHaveBeenCalledTimes(1);
    expect(transport.post.mock.calls[0][2].headers).toEqual({ 'Idempotency-Key': KEY });
    expect(listApplications).toHaveBeenCalledTimes(1);
    expect(listAccounts).toHaveBeenCalledTimes(1);
  });
  it('sends the label only when there is one', async () => {
    const { api, transport } = setup();
    await submit(api, { accountLabel: 'Akun Latihan' });
    expect(transport.post.mock.calls[0][1]).toEqual({ accountLabel: 'Akun Latihan' });
  });
  it('APPROVED but the account is not readable yet: account-pending (not verified, no account claimed)', async () => {
    const { api } = setup({ lists: { accounts: async () => [] } });
    expect(await submit(api)).toMatchObject({ outcome: 'account-pending', verified: false, account: null });
  });
  it.each([['SUBMITTED'], ['UNDER_REVIEW'], ['ACTION_REQUIRED'], ['DRAFT']])('a %s application is PENDING: not approved, no account', async (status) => {
    const answer = created({ ...application({ status, accountId: null, decisionAt: null }) });
    const { api } = setup({ post: async () => answer, lists: { applications: async () => [application({ status, accountId: null })], accounts: async () => [] } });
    expect(await submit(api)).toMatchObject({ outcome: 'pending', verified: false, account: null, application: { status } });
  });
  it.each([['REJECTED'], ['WITHDRAWN']])('a %s application is "not-approved"', async (status) => {
    const answer = created({ ...application({ status, accountId: null }) });
    const { api } = setup({ post: async () => answer, lists: { applications: async () => [application({ status, accountId: null })], accounts: async () => [] } });
    expect((await submit(api)).outcome).toBe('not-approved');
  });
  it('the lists do not show that application: a MISMATCH, never confirmed', async () => {
    const { api } = setup({ lists: { applications: async () => [] } });
    expect(await submit(api)).toMatchObject({ outcome: 'mismatch', verified: false });
  });
  it('lists that cannot be read after an answered POST: created-unverified (what the answer says, nothing more)', async () => {
    const { api } = setup({ lists: { applications: async () => { throw new AppError('x', { status: 503, code: 'DATABASE_BUSY' }); } } });
    expect(await submit(api)).toMatchObject({ outcome: 'created-unverified', verified: false, application: { applicationId: 21 } });
  });

  describe('an uncertain POST', () => {
    it('is NOT a failure: the lists show the application and the account, so it is confirmed-after-uncertain; still one POST and the SAME key', async () => {
      const { api, transport } = setup({ post: async () => { throw uncertain(); } });
      expect(await submit(api)).toMatchObject({ outcome: 'confirmed-after-uncertain', verified: true, account: { accountId: 31 } });
      expect(transport.post).toHaveBeenCalledTimes(1);
    });
    it('shows a pending application the lists hold, without claiming an account', async () => {
      const { api } = setup({ post: async () => { throw uncertain(ERROR_CODES.NETWORK_ERROR); }, lists: { applications: async () => [application({ status: 'UNDER_REVIEW', accountId: null })], accounts: async () => [] } });
      expect(await submit(api)).toMatchObject({ outcome: 'pending', account: null });
    });
    it('the lists show nothing: the ORIGINAL uncertain error is rethrown (neither created nor failed), and no second POST', async () => {
      const original = uncertain(ERROR_CODES.NETWORK_ERROR);
      const { api, transport } = setup({ post: async () => { throw original; }, lists: { applications: async () => [], accounts: async () => [] } });
      expect(await failure(submit(api))).toBe(original);
      expect(transport.post).toHaveBeenCalledTimes(1);
    });
    it('the lists cannot be read either: the original error, still uncertain', async () => {
      const original = uncertain();
      const { api } = setup({ post: async () => { throw original; }, lists: { accounts: async () => { throw new AppError('x', { status: 503, code: 'DATABASE_BUSY' }); } } });
      expect(await failure(submit(api))).toBe(original);
    });
    it('an application the lists hold that was REJECTED earlier is not taken for this intent', async () => {
      const original = uncertain();
      const { api } = setup({ post: async () => { throw original; }, lists: { applications: async () => [application({ status: 'REJECTED', accountId: null })], accounts: async () => [] } });
      expect(await failure(submit(api))).toBe(original);
    });
  });

  describe('definite refusals are rethrown; nothing is read; nothing is sent twice', () => {
    it.each([
      ['403 TERMS_NOT_ACCEPTED', new AppError('x', { status: 403, code: 'TERMS_NOT_ACCEPTED' })],
      ['403 RISK_PROFILE_REQUIRED', new AppError('x', { status: 403, code: 'RISK_PROFILE_REQUIRED' })],
      ['403 RISK_PROFILE_EXPIRED', new AppError('x', { status: 403, code: 'RISK_PROFILE_EXPIRED' })],
      ['409 ACCOUNT_ALREADY_EXISTS', new AppError('x', { status: 409, code: 'ACCOUNT_ALREADY_EXISTS' })],
      ['409 IDEMPOTENCY_KEY_REUSED', new AppError('x', { status: 409, code: 'IDEMPOTENCY_KEY_REUSED' })],
      ['400 VALIDATION_FAILED', new AppError('x', { status: 400, code: 'VALIDATION_FAILED' })],
      ['401', new AppError('x', { status: 401, code: 'SESSION_EXPIRED' })],
    ])('%s', async (_name, error) => {
      const { api, transport, listApplications } = setup({ post: async () => { throw error; } });
      expect(await failure(submit(api))).toBe(error);
      expect(transport.post).toHaveBeenCalledTimes(1);
      expect(listApplications).not.toHaveBeenCalled();
    });
    it.each([500, 502, 503, 504])('a %s with its own envelope is NOT "not created": it is uncertain, so the lists are read (still ONE POST, the same key)', async (status) => {
      const error = new AppError('x', { status, code: 'INTERNAL_ERROR' });
      const created_ = setup({ post: async () => { throw error; } });
      expect(await submit(created_.api)).toMatchObject({ outcome: 'confirmed-after-uncertain', verified: true });
      expect(created_.transport.post).toHaveBeenCalledTimes(1);
      const none = setup({ post: async () => { throw new AppError('x', { status, code: 'INTERNAL_ERROR' }); }, lists: { applications: async () => [], accounts: async () => [] } });
      expect(await failure(submit(none.api))).toMatchObject({ status, outcomeUncertain: true });
      expect(none.transport.post).toHaveBeenCalledTimes(1);
    });
    it.each([[400], [401], [403], [404], [409]])('a %s stays definite (not uncertain)', async (status) => {
      const { api } = setup({ post: async () => { throw new AppError('x', { status, code: 'X' }); } });
      expect((await failure(submit(api))).outcomeUncertain).toBe(false);
    });
  });

  it('needs the key of its intent, and refuses without sending', async () => {
    const { api, transport } = setup();
    for (const idempotencyKey of [undefined, '', 'x', null]) expect(await failure(submit(api, { idempotencyKey }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(transport.post).not.toHaveBeenCalled();
  });
  it('a session that changed during the reconciliation discards the result', async () => {
    const { api, state } = setup({ lists: { applications: async () => { state.generation = 9; return [application()]; } } });
    expect(await failure(submit(api))).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
  });
  it('logout during the POST: no reading for the new context', async () => {
    const gate = Promise.withResolvers();
    const { api, state, listApplications } = setup({ post: () => gate.promise });
    const call = submit(api);
    state.status = 'anonymous';
    gate.resolve(created());
    expect(await failure(call)).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
    expect(listApplications).not.toHaveBeenCalled();
  });
  it('checkApplication is READ only and says what the server holds', async () => {
    const { api, transport } = setup();
    expect(await api.checkApplication({ generation: 3 })).toMatchObject({ outcome: 'confirmed', verified: true, application: { applicationId: 21 } });
    const none = setup({ lists: { applications: async () => [], accounts: async () => [] } });
    expect(await none.api.checkApplication({ generation: 3 })).toMatchObject({ outcome: 'none', application: null, account: null });
    expect(transport.post).not.toHaveBeenCalled();
    expect(none.transport.post).not.toHaveBeenCalled();
  });
});
