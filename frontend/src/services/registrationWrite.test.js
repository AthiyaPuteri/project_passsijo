// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from './appError.js';
import { createRegisterApi } from './registerApi.js';
import { REGISTRATION_OPERATIONS, matchRegistrationOperation } from './registrationWritePolicy.js';
import { createRegistrationTransport } from './registrationWriteTransport.js';

const body = { username: 'budi.sim_01', email: 'budi.sim@example.test', password: 'a-long-synthetic-test-phrase' };
const userAnswer = { userId: 9, username: 'budi.sim_01', role: 'CUSTOMER', status: 'ACTIVE', email: 'budi.sim@example.test', emailVerified: false };
const created = (data = userAnswer) => ({ data, status: 201, headers: new Headers(), requestId: 'req-1' });
const clientOf = (impl) => ({ post: vi.fn(impl ?? (async () => created())) });
const failure = async (promise) => promise.then(() => { throw new Error('should have failed'); }, (error) => error);

describe('the allowlist', () => {
  it('has exactly one operation: POST /auth/register', () => {
    expect(REGISTRATION_OPERATIONS.map(({ name, method, path }) => ({ name, method, path }))).toEqual([{ name: 'register', method: 'POST', path: '/auth/register' }]);
    expect(Object.isFrozen(REGISTRATION_OPERATIONS)).toBe(true);
  });
  it.each([
    ['POST', '/auth/login'], ['POST', '/auth/login/verify'], ['POST', '/auth/refresh'], ['POST', '/auth/logout'], ['POST', '/orders'],
    ['POST', '/applications'], ['POST', '/me/consents'], ['POST', '/risk-assessments'], ['POST', '/auth/register/'], ['POST', '/auth/register?x=1'],
    ['POST', '/auth/../auth/register'], ['POST', 'https://evil.example/auth/register'], ['POST', '//evil.example/auth/register'], ['POST', '/AUTH/REGISTER'],
    ['GET', '/auth/register'], ['PUT', '/auth/register'], ['PATCH', '/auth/register'], ['DELETE', '/auth/register'], ['post', '/auth/register'], ['POST', ''], [undefined, '/auth/register'],
  ])('refuses %s %s', (method, path) => expect(matchRegistrationOperation(method, path)).toBeNull());
});

describe('the transport', () => {
  it('sends ONE public POST with the body, no header, no token, no cookies', async () => {
    const client = clientOf();
    const answer = await createRegistrationTransport({ client }).request('POST', '/auth/register', { body });
    expect(client.post).toHaveBeenCalledTimes(1);
    const [path, sent, options] = client.post.mock.calls[0];
    expect(path).toBe('/auth/register');
    expect(sent).toEqual(body);
    expect(options).toEqual({ auth: 'none', credentials: 'omit' });
    expect(options.headers).toBeUndefined();
    expect(answer).toMatchObject({ operation: 'register', status: 201, requestId: 'req-1', data: { userId: 9, username: 'budi.sim_01' } });
  });

  it('passes the AbortSignal and nothing else', async () => {
    const client = clientOf();
    const { signal } = new AbortController();
    await createRegistrationTransport({ client }).request('POST', '/auth/register', { body, signal });
    expect(client.post.mock.calls[0][2]).toEqual({ auth: 'none', credentials: 'omit', signal });
  });

  it.each([
    ['headers', { headers: { Authorization: 'Bearer x' } }],
    ['an Idempotency-Key', { headers: { 'Idempotency-Key': 'k' } }],
    ['generation', { generation: 1 }],
    ['auth', { auth: 'bearer' }],
    ['replay', { replay: 'safe' }],
    ['query', { query: { a: 1 } }],
    ['credentials', { credentials: 'include' }],
    ['timeoutMs', { timeoutMs: 0 }],
  ])('refuses %s and sends nothing', async (_name, extra) => {
    const client = clientOf();
    const error = await failure(createRegistrationTransport({ client }).request('POST', '/auth/register', { body, ...extra }));
    expect(error).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(client.post).not.toHaveBeenCalled();
  });

  it.each([
    ['another path', 'POST', '/auth/login'],
    ['another method', 'PUT', '/auth/register'],
  ])('refuses %s and sends nothing', async (_name, method, path) => {
    const client = clientOf();
    expect(await failure(createRegistrationTransport({ client }).request(method, path, { body }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(client.post).not.toHaveBeenCalled();
  });

  it.each([
    ['an extra field (a role)', { ...body, role: 'STAFF' }],
    ['a missing field', { username: body.username, email: body.email }],
    ['an upper-case username', { ...body, username: 'Budi' }],
    ['a bad address', { ...body, email: 'nope' }],
    ['a password over 72 bytes', { ...body, password: 'x'.repeat(73) }],
    ['no body', undefined],
  ])('refuses %s and sends nothing', async (_name, bad) => {
    const client = clientOf();
    expect(await failure(createRegistrationTransport({ client }).request('POST', '/auth/register', { body: bad }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(client.post).not.toHaveBeenCalled();
  });

  it('refuses a call that is not an options object, and a signal that is not an AbortSignal', async () => {
    const client = clientOf();
    const transport = createRegistrationTransport({ client });
    expect(await failure(transport.request('POST', '/auth/register'))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(await failure(transport.request('POST', '/auth/register', { body, signal: {} }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(client.post).not.toHaveBeenCalled();
  });

  describe('never sends again', () => {
    it.each([
      ['a timeout', new AppError('t', { code: ERROR_CODES.REQUEST_TIMEOUT, outcomeUncertain: true })],
      ['a lost connection', new AppError('n', { code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true })],
      ['a gateway error', new AppError('g', { status: 504, code: ERROR_CODES.NON_JSON_ERROR_RESPONSE, outcomeUncertain: true })],
      ['a 409', new AppError('c', { status: 409, code: 'USERNAME_TAKEN' })],
      ['a 429', new AppError('r', { status: 429, code: 'TOO_MANY_REQUESTS', retryAfterSeconds: 5 })],
      ['a 400', new AppError('b', { status: 400, code: 'VALIDATION_FAILED' })],
      ['a 500 with its own envelope', new AppError('s', { status: 500, code: 'INTERNAL_ERROR' })],
      ['a 503 with its own envelope', new AppError('s', { status: 503, code: 'DATABASE_BUSY', retryAfterSeconds: 2 })],
    ])('%s: one request, the same error, no second try', async (_name, error) => {
      const client = clientOf(async () => { throw error; });
      expect(await failure(createRegistrationTransport({ client }).request('POST', '/auth/register', { body }))).toBe(error);
      expect(client.post).toHaveBeenCalledTimes(1);
    });
  });

  describe('5xx is uncertain, 400/409/429 are definite (REG-08, Batch 18c)', () => {
    it.each([500, 502, 503, 504])('a %s with its own error envelope is marked outcomeUncertain by the transport, and nothing is sent again', async (status) => {
      const client = clientOf(async () => { throw new AppError('s', { status, code: 'INTERNAL_ERROR' }); });
      const error = await failure(createRegistrationTransport({ client }).request('POST', '/auth/register', { body }));
      expect(error).toMatchObject({ status, outcomeUncertain: true });
      expect(client.post).toHaveBeenCalledTimes(1);
    });
    it.each([[400, 'VALIDATION_FAILED'], [409, 'USERNAME_TAKEN'], [409, 'EMAIL_TAKEN'], [429, 'TOO_MANY_REQUESTS']])('a %s %s stays definite (not uncertain)', async (status, code) => {
      const client = clientOf(async () => { throw new AppError('d', { status, code }); });
      expect((await failure(createRegistrationTransport({ client }).request('POST', '/auth/register', { body }))).outcomeUncertain).toBe(false);
    });
    it('a failure with no HTTP status (abort) is not changed by this rule', async () => {
      const client = clientOf(async () => { throw new AppError('a', { code: ERROR_CODES.REQUEST_ABORTED }); });
      expect((await failure(createRegistrationTransport({ client }).request('POST', '/auth/register', { body }))).outcomeUncertain).toBe(false);
    });
  });

  describe('an answer that is not what a registration gives is uncertain (the account may exist)', () => {
    it.each([
      ['status 200', { ...created(), status: 200 }],
      ['status 204', { data: null, status: 204 }],
      ['no body', created(null)],
      ['a STAFF user', created({ ...userAnswer, role: 'STAFF' })],
      ['another username', created({ ...userAnswer, username: 'someone_else' })],
      ['another address', created({ ...userAnswer, email: 'other@example.test' })],
      ['text', created('Created')],
      ['an array', created([userAnswer])],
    ])('%s', async (_name, answer) => {
      const client = clientOf(async () => answer);
      const error = await failure(createRegistrationTransport({ client }).request('POST', '/auth/register', { body }));
      expect(error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
      expect(client.post).toHaveBeenCalledTimes(1);
    });
  });

  describe('one at a time', () => {
    it('the same registration while one is on the wire shares that request', async () => {
      const gate = Promise.withResolvers();
      const client = clientOf(() => gate.promise);
      const transport = createRegistrationTransport({ client });
      const first = transport.request('POST', '/auth/register', { body });
      const second = transport.request('POST', '/auth/register', { body: { ...body } });
      gate.resolve(created());
      expect((await first).data).toEqual((await second).data);
      expect(client.post).toHaveBeenCalledTimes(1);
    });

    it('another registration while one is on the wire is refused, then allowed once it is over', async () => {
      const gate = Promise.withResolvers();
      const client = clientOf(() => gate.promise);
      const transport = createRegistrationTransport({ client });
      const first = transport.request('POST', '/auth/register', { body });
      expect(await failure(transport.request('POST', '/auth/register', { body: { ...body, username: 'other_name' } }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
      gate.resolve(created());
      await first;
      client.post.mockImplementation(async () => created({ ...userAnswer, username: 'other_name' }));
      await transport.request('POST', '/auth/register', { body: { ...body, username: 'other_name' } });
      expect(client.post).toHaveBeenCalledTimes(2);
    });

    it('a failed registration does not block the next one', async () => {
      const client = clientOf(async () => { throw new AppError('x', { status: 500, code: 'INTERNAL_ERROR' }); });
      const transport = createRegistrationTransport({ client });
      await failure(transport.request('POST', '/auth/register', { body }));
      client.post.mockImplementation(async () => created());
      await expect(transport.request('POST', '/auth/register', { body })).resolves.toMatchObject({ status: 201 });
    });
  });

  it('needs an HTTP client', () => {
    expect(() => createRegistrationTransport()).toThrow(TypeError);
    expect(() => createRegistrationTransport({ client: {} })).toThrow(TypeError);
  });
});

describe('the API', () => {
  it('registers and returns the checked user, and nothing else', async () => {
    const client = clientOf();
    const api = createRegisterApi(createRegistrationTransport({ client }));
    const result = await api.register(body);
    expect(Object.keys(result)).toEqual(['user']);
    expect(result.user).toEqual({ userId: 9, username: 'budi.sim_01', email: 'budi.sim@example.test', status: 'ACTIVE', emailVerified: false });
    expect(JSON.stringify(result)).not.toContain(body.password);
  });

  it('refuses an invalid registration before it reaches the transport', async () => {
    const transport = { request: vi.fn() };
    const api = createRegisterApi(transport);
    expect(await failure(api.register({ ...body, username: 'NO' }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(await failure(api.register())).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(transport.request).not.toHaveBeenCalled();
  });

  it('needs a transport', () => {
    expect(() => createRegisterApi()).toThrow(TypeError);
  });
});

describe('the sources', () => {
  const read = (name) => readFileSync(join(import.meta.dirname, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const files = ['registrationWritePolicy.js', 'registrationWriteTransport.js', 'registerApi.js', 'registrationWriteSetup.js'];
  it.each(files)('%s makes no key, token, header, storage, timer or log', (name) => {
    const text = read(name);
    expect(text).not.toMatch(/Idempotency|randomUUID|Authorization|Bearer|accessToken|refreshToken/i);
    expect(text).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|console\./);
    expect(text).not.toMatch(/\bset(Timeout|Interval)\s*\(/);
  });
});
