// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from './appError.js';
import { ONBOARDING_WRITE_OPERATIONS, matchOnboardingOperation } from './onboardingWritePolicy.js';
import { createOnboardingWriteApi } from './onboardingWriteApi.js';
import { createOnboardingWriteTransport } from './onboardingWriteTransport.js';

const body = { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' };
const accepted = (version = 1, overrides = {}) => ({
  purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', policyId: 7, version, textUri: '/policies/7/v1', textSha256: 'a'.repeat(64), publishedAt: '2026-12-01T00:00:00Z',
  allowedActions: ['ACCEPT', 'DECLINE'], status: 'ACCEPTED', permitted: true, lastDecision: { consentEventId: 5, action: 'ACCEPT', version, decidedAt: '2026-12-18T03:00:00Z' }, ...overrides,
});
const pending = (version = 1) => accepted(version, { status: 'NO_DECISION', permitted: false, lastDecision: null });
const answer = (data, status = 201) => ({ data, status, headers: new Headers(), requestId: 'req-1' });
const failure = async (promise) => promise.then(() => { throw new Error('should have failed'); }, (error) => error);
const uncertain = (code = ERROR_CODES.REQUEST_TIMEOUT) => new AppError('x', { code, outcomeUncertain: true });

function setup({ post, auth } = {}) {
  const state = { status: 'authenticated', generation: 3, ...auth };
  const transport = { post: vi.fn(post ?? (async () => answer(accepted()))) };
  const writeTransport = createOnboardingWriteTransport({ transport, getAuth: () => state });
  return { state, transport, writeTransport };
}

describe('the allowlist', () => {
  it('has exactly three operations (Batch 18d added the risk assessment and the application): the consent, the risk assessment, the application', () => {
    expect(ONBOARDING_WRITE_OPERATIONS.map(({ name, method, path, idempotency }) => ({ name, method, path, idempotency }))).toEqual([
      { name: 'recordConsent', method: 'POST', path: '/me/consents', idempotency: 'none' },
      { name: 'submitRiskAssessment', method: 'POST', path: '/risk-assessments', idempotency: 'none' },
      { name: 'submitApplication', method: 'POST', path: '/applications', idempotency: 'required' },
    ]);
    expect(Object.isFrozen(ONBOARDING_WRITE_OPERATIONS)).toBe(true);
  });
  it.each([
    ['POST', '/orders'], ['POST', '/orders/1/cancel'], ['POST', '/accounts/1/runs'], ['POST', '/accounts/1/transfers'],
    ['POST', '/watchlists'], ['POST', '/notifications/read-all'], ['POST', '/me/devices/1/revoke'], ['PUT', '/me/profile'], ['POST', '/posts'], ['POST', '/auth/register'], ['POST', '/auth/login'],
    ['GET', '/me/consents'], ['PUT', '/me/consents'], ['DELETE', '/me/consents'], ['POST', '/me/consents/'], ['POST', '/me/consents?x=1'], ['POST', 'https://evil.example/me/consents'], ['post', '/me/consents'], [undefined, '/me/consents'],
  ])('refuses %s %s', (method, path) => expect(matchOnboardingOperation(method, path)).toBeNull());
  it.each([
    ['another purpose (marketing)', { ...body, purposeCode: 'MARKETING_COMMUNICATIONS', action: 'GRANT' }],
    ['another purpose with ACCEPT', { ...body, purposeCode: 'OPTIONAL_ANALYTICS' }],
    ['DECLINE', { ...body, action: 'DECLINE' }],
    ['GRANT', { ...body, action: 'GRANT' }],
    ['REVOKE', { ...body, action: 'REVOKE' }],
    ['version 0', { ...body, version: 0 }],
    ['a version that is text', { ...body, version: '1' }],
    ['a fraction', { ...body, version: 1.5 }],
    ['an extra field', { ...body, policyId: 7 }],
    ['a missing field', { purposeCode: 'TERMS_ACCEPTANCE', action: 'ACCEPT' }],
    ['an array', [body]],
    ['nothing', undefined],
  ])('refuses the body with %s', (_name, bad) => expect(ONBOARDING_WRITE_OPERATIONS[0].validBody(bad)).toBe(false));
});

describe('the transport', () => {
  it('sends ONE bearer POST, replay never, with the generation, and returns the checked consent', async () => {
    const { transport, writeTransport } = setup();
    const result = await writeTransport.request('POST', '/me/consents', { body, generation: 3 });
    expect(transport.post).toHaveBeenCalledTimes(1);
    expect(transport.post).toHaveBeenCalledWith('/me/consents', body, { auth: 'bearer', replay: 'never', generation: 3 });
    expect(result).toMatchObject({ operation: 'recordConsent', status: 201, requestId: 'req-1', data: { purposeCode: 'TERMS_ACCEPTANCE', permitted: true, version: 1 } });
    expect(result.data.textUri).toBeUndefined();
  });

  it('answers 200 for a decision that was already the customer\'s (nothing added)', async () => {
    const { writeTransport } = setup({ post: async () => answer(accepted(), 200) });
    expect((await writeTransport.request('POST', '/me/consents', { body, generation: 3 })).status).toBe(200);
  });

  it.each([
    ['headers', { headers: { Authorization: 'Bearer x' } }], ['an Idempotency-Key', { headers: { 'Idempotency-Key': 'k' } }], ['auth', { auth: 'none' }],
    ['replay', { replay: 'safe' }], ['query', { query: { a: 1 } }], ['timeoutMs', { timeoutMs: 0 }],
  ])('refuses %s and sends nothing', async (_name, extra) => {
    const { transport, writeTransport } = setup();
    expect(await failure(writeTransport.request('POST', '/me/consents', { body, generation: 3, ...extra }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(transport.post).not.toHaveBeenCalled();
  });

  it.each([
    ['no generation', { body }], ['a generation that is not a whole number', { body, generation: '3' }], ['a negative generation', { body, generation: -1 }],
    ['a signal that is not one', { body, generation: 3, signal: {} }], ['another purpose', { body: { ...body, purposeCode: 'ACCOUNT_LINK', action: 'GRANT' }, generation: 3 }],
  ])('refuses %s and sends nothing', async (_name, input) => {
    const { transport, writeTransport } = setup();
    expect(await failure(writeTransport.request('POST', '/me/consents', input))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(transport.post).not.toHaveBeenCalled();
  });

  it.each([['/orders'], ['/me/devices/1/revoke'], ['/risk-assessments/1'], ['/applications/1'], ['/accounts/1/runs']])('refuses POST %s and sends nothing', async (path) => {
    const { transport, writeTransport } = setup();
    expect(await failure(writeTransport.request('POST', path, { body: {}, generation: 3 }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(transport.post).not.toHaveBeenCalled();
  });

  it('refuses before sending when the session is not authenticated or is another generation', async () => {
    for (const auth of [{ status: 'anonymous' }, { status: 'checking' }, { generation: 4 }]) {
      const { transport, writeTransport } = setup({ auth });
      expect(await failure(writeTransport.request('POST', '/me/consents', { body, generation: 3 }))).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: false });
      expect(transport.post).not.toHaveBeenCalled();
    }
  });

  it('a double click shares one request', async () => {
    const gate = Promise.withResolvers();
    const { transport, writeTransport } = setup({ post: () => gate.promise });
    const first = writeTransport.request('POST', '/me/consents', { body, generation: 3 });
    const second = writeTransport.request('POST', '/me/consents', { body: { ...body }, generation: 3 });
    gate.resolve(answer(accepted()));
    expect((await first).data).toEqual((await second).data);
    expect(transport.post).toHaveBeenCalledTimes(1);
  });

  describe('session changes while the request is on the wire', () => {
    it('logout during the POST: the late answer is DISCARDED and uncertain, never applied', async () => {
      const gate = Promise.withResolvers();
      const { state, writeTransport } = setup({ post: () => gate.promise });
      const pendingCall = writeTransport.request('POST', '/me/consents', { body, generation: 3 });
      state.status = 'anonymous';
      gate.resolve(answer(accepted()));
      expect(await failure(pendingCall)).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: true });
    });
    it('another account signs in during the POST: the late answer is discarded', async () => {
      const gate = Promise.withResolvers();
      const { state, writeTransport } = setup({ post: () => gate.promise });
      const pendingCall = writeTransport.request('POST', '/me/consents', { body, generation: 3 });
      state.generation = 4;
      gate.resolve(answer(accepted()));
      expect(await failure(pendingCall)).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: true });
    });
    it('a late FAILURE after the session changed is discarded too', async () => {
      const gate = Promise.withResolvers();
      const { state, writeTransport } = setup({ post: () => gate.promise });
      const pendingCall = writeTransport.request('POST', '/me/consents', { body, generation: 3 });
      state.status = 'anonymous';
      gate.reject(new AppError('x', { status: 409, code: 'POLICY_VERSION_OUTDATED' }));
      expect(await failure(pendingCall)).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: true });
    });
  });

  describe('never sends again', () => {
    it.each([
      ['a timeout', uncertain()],
      ['a lost connection', uncertain(ERROR_CODES.NETWORK_ERROR)],
      ['a 409 outdated', new AppError('x', { status: 409, code: 'POLICY_VERSION_OUTDATED' })],
      ['a 401', new AppError('x', { status: 401, code: 'TOKEN_EXPIRED' })],
      ['a 503', new AppError('x', { status: 503, code: 'DATABASE_BUSY' })],
    ])('%s: one request, the same error', async (_name, error) => {
      const { transport, writeTransport } = setup({ post: async () => { throw error; } });
      expect(await failure(writeTransport.request('POST', '/me/consents', { body, generation: 3 }))).toBe(error);
      expect(transport.post).toHaveBeenCalledTimes(1);
    });
  });

  describe('an answer that is not what was asked is uncertain (the server may have recorded it)', () => {
    it.each([
      ['status 204', { data: null, status: 204 }],
      ['another policy', answer(accepted(1, { purposeCode: 'OPTIONAL_ANALYTICS', policyKind: 'CONSENT', allowedActions: ['GRANT'], lastDecision: { consentEventId: 5, action: 'ACCEPT', version: 1, decidedAt: '2026-12-18T03:00:00Z' } }))],
      ['no decision shown', answer(pending())],
      ['another version', answer(accepted(2))],
      ['a REVOKE shown', answer(accepted(1, { lastDecision: { consentEventId: 5, action: 'REVOKE', version: 1, decidedAt: '2026-12-18T03:00:00Z' } }))],
      ['text', answer('Created')],
      ['an array', answer([accepted()])],
      ['a bad status value', answer(accepted(1, { status: 'DONE' }))],
    ])('%s', async (_name, bad) => {
      const { writeTransport } = setup({ post: async () => bad });
      expect(await failure(writeTransport.request('POST', '/me/consents', { body, generation: 3 }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
    });
  });

  it('needs an auth transport and getAuth', () => {
    expect(() => createOnboardingWriteTransport()).toThrow(TypeError);
    expect(() => createOnboardingWriteTransport({ transport: {} })).toThrow(TypeError);
    expect(() => createOnboardingWriteTransport({ transport: { post() {} } })).toThrow(TypeError);
  });
});

describe('the write API (acceptTerms, with its read-back)', () => {
  function api({ post, list, auth } = {}) {
    const parts = setup({ post, auth });
    const listConsents = vi.fn(list ?? (async () => [accepted()]));
    const none = async () => [];
    return { ...parts, listConsents, api: createOnboardingWriteApi({ writeTransport: parts.writeTransport, listConsents, listRiskAssessments: none, listApplications: none, listAccounts: none }) };
  }

  it('POST, then a read-back that shows the decision: recorded and verified', async () => {
    const { api: write, transport, listConsents } = api();
    const result = await write.acceptTerms({ version: 1, generation: 3 });
    expect(result).toMatchObject({ outcome: 'recorded', verified: true, consent: { purposeCode: 'TERMS_ACCEPTANCE', permitted: true } });
    expect(transport.post).toHaveBeenCalledTimes(1);
    expect(listConsents).toHaveBeenCalledTimes(1);
    expect(transport.post.mock.calls[0][1]).toEqual(body);
  });

  it('a duplicate of the same decision (answered 200) is verified the same way and adds nothing', async () => {
    const { api: write, transport } = api({ post: async () => answer(accepted(), 200) });
    expect((await write.acceptTerms({ version: 1, generation: 3 })).outcome).toBe('recorded');
    expect(transport.post).toHaveBeenCalledTimes(1);
  });

  it('a read-back that does not show the decision (the server lists another version) is a MISMATCH, never "recorded"', async () => {
    const { api: write } = api({ list: async () => [accepted(2, { status: 'OUTDATED', permitted: false })] });
    const result = await write.acceptTerms({ version: 1, generation: 3 });
    expect(result).toMatchObject({ outcome: 'mismatch', verified: false });
    expect(result.consent.version).toBe(2);
  });

  it('a read-back with no terms policy at all is a mismatch with no consent', async () => {
    const { api: write } = api({ list: async () => [] });
    expect(await write.acceptTerms({ version: 1, generation: 3 })).toMatchObject({ outcome: 'mismatch', verified: false, consent: null });
  });

  it('a read-back that fails after an answered POST is "recorded-unverified": the answer says so, the list was not seen', async () => {
    const { api: write } = api({ list: async () => { throw new AppError('x', { status: 503, code: 'DATABASE_BUSY' }); } });
    expect(await write.acceptTerms({ version: 1, generation: 3 })).toMatchObject({ outcome: 'recorded-unverified', verified: false });
  });

  describe('an uncertain POST', () => {
    it('is NOT a failure: a read-back that shows the decision proves it', async () => {
      const { api: write, transport } = api({ post: async () => { throw uncertain(); } });
      expect(await write.acceptTerms({ version: 1, generation: 3 })).toMatchObject({ outcome: 'recorded-after-uncertain', verified: true });
      expect(transport.post).toHaveBeenCalledTimes(1);
    });
    it('a read-back that does not show it leaves the outcome uncertain (the original error), still one POST', async () => {
      const original = uncertain(ERROR_CODES.NETWORK_ERROR);
      const { api: write, transport } = api({ post: async () => { throw original; }, list: async () => [pending()] });
      expect(await failure(write.acceptTerms({ version: 1, generation: 3 }))).toBe(original);
      expect(transport.post).toHaveBeenCalledTimes(1);
    });
    it('a read-back that fails too leaves it uncertain', async () => {
      const original = uncertain();
      const { api: write } = api({ post: async () => { throw original; }, list: async () => { throw new AppError('x', { status: 503, code: 'DATABASE_BUSY' }); } });
      expect(await failure(write.acceptTerms({ version: 1, generation: 3 }))).toBe(original);
    });
  });

  describe('definite refusals are rethrown and nothing is read or repeated', () => {
    it.each([
      ['409 POLICY_VERSION_OUTDATED', new AppError('x', { status: 409, code: 'POLICY_VERSION_OUTDATED' })],
      ['404 POLICY_NOT_FOUND', new AppError('x', { status: 404, code: 'POLICY_NOT_FOUND' })],
      ['400 CONSENT_ACTION_NOT_ALLOWED', new AppError('x', { status: 400, code: 'CONSENT_ACTION_NOT_ALLOWED' })],
      ['401 session expired', new AppError('x', { status: 401, code: 'SESSION_EXPIRED' })],
    ])('%s', async (_name, error) => {
      const { api: write, transport, listConsents } = api({ post: async () => { throw error; } });
      expect(await failure(write.acceptTerms({ version: 1, generation: 3 }))).toBe(error);
      expect(transport.post).toHaveBeenCalledTimes(1);
      expect(listConsents).not.toHaveBeenCalled();
    });
  });

  describe('the session', () => {
    it('is expired before the call: nothing is sent', async () => {
      const { api: write, transport } = api({ auth: { status: 'anonymous' } });
      expect(await failure(write.acceptTerms({ version: 1, generation: 3 }))).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
      expect(transport.post).not.toHaveBeenCalled();
    });
    it('changes during the read-back: the result is discarded', async () => {
      const { api: write, state } = api({ list: async () => { state.generation = 9; return [accepted()]; } });
      expect(await failure(write.acceptTerms({ version: 1, generation: 3 }))).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
    });
    it('logout during the POST: no read-back is made for the new context and the call ends aborted', async () => {
      const gate = Promise.withResolvers();
      const { api: write, state, listConsents } = api({ post: () => gate.promise });
      const call = write.acceptTerms({ version: 1, generation: 3 });
      state.status = 'anonymous';
      gate.resolve(answer(accepted()));
      expect(await failure(call)).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
      expect(listConsents).not.toHaveBeenCalled();
    });
  });

  it('refuses a version that is not a positive whole number, without sending', async () => {
    const { api: write, transport } = api();
    for (const version of [undefined, 0, -1, 1.5, '1', null]) expect(await failure(write.acceptTerms({ version, generation: 3 }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(transport.post).not.toHaveBeenCalled();
  });

  it('checkTerms reads only (the "Periksa lagi"): it sends nothing', async () => {
    const { api: write, transport } = api({ list: async () => [pending()] });
    expect(await write.checkTerms({ generation: 3 })).toMatchObject({ consent: { purposeCode: 'TERMS_ACCEPTANCE', permitted: false } });
    expect(transport.post).not.toHaveBeenCalled();
  });

  it('needs its parts', () => {
    expect(() => createOnboardingWriteApi()).toThrow(TypeError);
    expect(() => createOnboardingWriteApi({ writeTransport: { request() {}, isCurrent() {} } })).toThrow(TypeError);
    expect(() => createOnboardingWriteApi({ writeTransport: { request() {}, isCurrent() {} }, listConsents() {} })).toThrow(TypeError);
  });
});
