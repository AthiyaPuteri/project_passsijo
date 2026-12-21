// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from './appError.js';
import { SUPPORT_WRITE_OPERATIONS, matchSupportOperation } from './supportWritePolicy.js';
import { createSupportWriteApi } from './supportWriteApi.js';
import { createSupportWriteTransport } from './supportWriteTransport.js';

const created = (extra = {}) => ({ caseId: 9, caseNumber: 'SUP-20261210-ABC234', subject: 'Judul pertanyaan', category: 'TRADING', priority: 'NORMAL', status: 'OPEN', orderId: null, paperTransferId: null, openedAt: '2026-12-10T07:06:00Z', firstResponseDueAt: null, firstRespondedAt: null, resolvedAt: null, ...extra });
const thread = (extra = {}) => created({ caseId: 4, messages: [{ messageId: 1, authorType: 'CUSTOMER', body: 'Halo', createdAt: '2026-12-10T07:06:00Z' }], ...extra });
const OPEN_BODY = { subject: 'Judul pertanyaan', category: 'TRADING', message: 'Isi pesan' };

function setup({ answer, failure, auth = { status: 'authenticated', generation: 1 } } = {}) {
  const state = { ...auth };
  const post = vi.fn(async () => {
    if (failure) throw failure;
    return answer;
  });
  const transport = createSupportWriteTransport({ transport: { post }, getAuth: () => ({ ...state }) });
  return { transport, post, state };
}
const failure = (promise) => promise.then(() => null, (error) => error);

describe('the allowlist (closed: two POSTs)', () => {
  it('names exactly openCase and replyCase, and matches only POST on those two paths', () => {
    expect(SUPPORT_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['openCase', 'replyCase']);
    expect(matchSupportOperation('POST', '/support/cases')?.operation.name).toBe('openCase');
    expect(matchSupportOperation('POST', '/support/cases/12/messages')).toMatchObject({ caseId: 12 });
    for (const [method, path] of [['GET', '/support/cases'], ['PUT', '/support/cases'], ['DELETE', '/support/cases/1'], ['PATCH', '/support/cases/1/messages'], ['POST', '/support/cases/1'], ['POST', '/support/cases/0/messages'], ['POST', '/support/cases/-1/messages'], ['POST', '/support/cases/1.5/messages'], ['POST', '/support/cases/01/messages'], ['POST', '/support/cases/abc/messages'], ['POST', '/support/cases/1/messages/'], ['POST', '/support/cases/1/messages?x=1'], ['POST', '/support/cases/../orders'], ['POST', '/support/cases//messages'], ['POST', '/support/cases/1/resolve'], ['POST', '/support/cases/1/attachments'], ['POST', '/staff/support/cases/1/messages'], ['POST', '/staff/support/cases/1/assign'], ['POST', '/staff/support/cases/1/resolve'], ['POST', '/orders'], ['POST', '/me/consents'], ['POST', '/posts'], ['POST', '/files'], ['POST', '/support/cases/99999999999999999/messages'], ['post', '/support/cases'], [null, '/support/cases'], ['POST', null]]) {
      expect(matchSupportOperation(method, path), `${method} ${path}`).toBeNull();
    }
  });
});

describe('the transport: what is refused BEFORE anything is sent', () => {
  it.each([
    ['GET', '/support/cases', { body: OPEN_BODY, generation: 1 }],
    ['POST', '/orders', { body: OPEN_BODY, generation: 1 }],
    ['POST', '/support/cases', { body: { ...OPEN_BODY, orderId: 3 }, generation: 1 }],
    ['POST', '/support/cases', { body: { ...OPEN_BODY, category: 'APPEAL' }, generation: 1 }],
    ['POST', '/support/cases', { body: { ...OPEN_BODY, subject: 'abc' }, generation: 1 }],
    ['POST', '/support/cases', { body: OPEN_BODY }],
    ['POST', '/support/cases', { body: OPEN_BODY, generation: -1 }],
    ['POST', '/support/cases', { body: OPEN_BODY, generation: 1, headers: { 'Idempotency-Key': 'x' } }],
    ['POST', '/support/cases', { body: OPEN_BODY, generation: 1, idempotencyKey: 'x' }],
    ['POST', '/support/cases', { body: OPEN_BODY, generation: 1, replay: 'always' }],
    ['POST', '/support/cases', { body: OPEN_BODY, generation: 1, signal: {} }],
    ['POST', '/support/cases/3/messages', { body: { body: '' }, generation: 1 }],
    ['POST', '/support/cases/3/messages', { body: { body: 'x', extra: 1 }, generation: 1 }],
    ['POST', '/support/cases/3/messages', 'texto'],
    ['POST', '/support/cases/3/messages', null],
  ])('%s %s %j is INVALID_REQUEST and sends nothing', async (method, path, input) => {
    const { transport, post } = setup({ answer: { status: 201, data: created() } });
    const error = await failure(transport.request(method, path, input));
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(post).not.toHaveBeenCalled();
  });

  it('refuses a request when the session is not the generation it started under, and sends nothing (sent: not uncertain)', async () => {
    const { transport, post } = setup({ answer: { status: 201, data: created() }, auth: { status: 'authenticated', generation: 2 } });
    const error = await failure(transport.request('POST', '/support/cases', { body: OPEN_BODY, generation: 1 }));
    expect(error).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: false });
    expect(post).not.toHaveBeenCalled();
    const anonymous = setup({ answer: { status: 201, data: created() }, auth: { status: 'anonymous', generation: 1 } });
    expect((await failure(anonymous.transport.request('POST', '/support/cases', { body: OPEN_BODY, generation: 1 }))).code).toBe(ERROR_CODES.REQUEST_ABORTED);
  });
});

describe('the transport: what is sent', () => {
  it('one POST: bearer, replay never, the generation, the body as given, and NO header', async () => {
    const { transport, post } = setup({ answer: { status: 201, data: created(), requestId: 'r-1' } });
    const result = await transport.request('POST', '/support/cases', { body: OPEN_BODY, generation: 1 });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('/support/cases', OPEN_BODY, { auth: 'bearer', replay: 'never', generation: 1 });
    expect(result).toMatchObject({ operation: 'openCase', status: 201, requestId: 'r-1', data: { caseId: 9 } });
    expect(Object.keys(post.mock.calls[0][2])).not.toContain('headers');
  });

  it('the text is sent EXACTLY as typed (not trimmed, not cleaned)', async () => {
    const typed = { subject: '  Judul   dengan spasi  ', category: 'OTHER', message: '  Baris\r\n\r\n\r\n\r\nlain  ' };
    const { transport, post } = setup({ answer: { status: 201, data: created({ category: 'OTHER' }) } });
    await transport.request('POST', '/support/cases', { body: typed, generation: 1 });
    expect(post.mock.calls[0][1]).toEqual(typed);
  });

  it('two identical calls on the wire share ONE request (a double click sends one write)', async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const post = vi.fn(async () => { await gate; return { status: 201, data: created() }; });
    const transport = createSupportWriteTransport({ transport: { post }, getAuth: () => ({ status: 'authenticated', generation: 1 }) });
    const first = transport.request('POST', '/support/cases', { body: OPEN_BODY, generation: 1 });
    const second = transport.request('POST', '/support/cases', { body: OPEN_BODY, generation: 1 });
    release();
    expect(await first).toEqual(await second);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('a reply is checked to be about the case that was written on, and it has messages', async () => {
    const ok = setup({ answer: { status: 201, data: thread() } });
    expect((await ok.transport.request('POST', '/support/cases/4/messages', { body: { body: 'Halo' }, generation: 1 })).data.messages).toHaveLength(1);
    const other = setup({ answer: { status: 201, data: thread({ caseId: 5 }) } });
    const error = await failure(other.transport.request('POST', '/support/cases/4/messages', { body: { body: 'Halo' }, generation: 1 }));
    expect(error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
  });
});

describe('the transport: outcomes that are not certain are never sent again', () => {
  it.each([
    ['a 200 where 201 is promised', { status: 200, data: created() }],
    ['a body that is not a case', { status: 201, data: 'ok' }],
    ['a case with another topic', { status: 201, data: created({ category: 'ACCOUNT' }) }],
    ['a case that is not OPEN', { status: 201, data: created({ status: 'ASSIGNED' }) }],
    ['a case that names an order we did not send', { status: 201, data: created({ orderId: 3 }) }],
    ['a case number the server does not make', { status: 201, data: created({ caseNumber: 'KASUS-1' }) }],
    ['a case with a missing field', { status: 201, data: { caseId: 3 } }],
  ])('%s is INVALID_RESPONSE, outcomeUncertain, and exactly one POST was made', async (_label, answer) => {
    const { transport, post } = setup({ answer });
    const error = await failure(transport.request('POST', '/support/cases', { body: OPEN_BODY, generation: 1 }));
    expect(error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
    expect(post).toHaveBeenCalledTimes(1);
  });

  it.each([500, 502, 503, 504])('a %i is marked outcomeUncertain (the contract promises no 5xx) and is NOT sent again', async (status) => {
    const { transport, post } = setup({ failure: new AppError('x', { status, code: 'INTERNAL_ERROR' }) });
    const error = await failure(transport.request('POST', '/support/cases', { body: OPEN_BODY, generation: 1 }));
    expect(error.outcomeUncertain).toBe(true);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it.each([[400, 'VALIDATION_FAILED'], [404, 'CASE_NOT_FOUND'], [409, 'TOO_MANY_OPEN_CASES'], [409, 'CASE_CLOSED'], [403, 'CUSTOMERS_ONLY']])('a documented %i %s is a CERTAIN failure (not uncertain)', async (status, code) => {
    const { transport } = setup({ failure: new AppError('x', { status, code }) });
    const error = await failure(transport.request('POST', '/support/cases', { body: OPEN_BODY, generation: 1 }));
    expect(error.outcomeUncertain).toBe(false);
    expect(error.status).toBe(status);
  });

  it('a failure the HTTP client already marked uncertain (timeout, lost connection) stays uncertain', async () => {
    const { transport } = setup({ failure: new AppError('x', { code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true }) });
    expect((await failure(transport.request('POST', '/support/cases', { body: OPEN_BODY, generation: 1 }))).outcomeUncertain).toBe(true);
  });

  it('an answer that arrives after the session CHANGED is discarded (never applied to the new session) and says the write may have happened', async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const state = { status: 'authenticated', generation: 1 };
    const post = vi.fn(async () => { await gate; return { status: 201, data: created() }; });
    const transport = createSupportWriteTransport({ transport: { post }, getAuth: () => ({ ...state }) });
    const pending = failure(transport.request('POST', '/support/cases', { body: OPEN_BODY, generation: 1 }));
    state.generation = 2;
    release();
    expect(await pending).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: true });
    const failing = vi.fn(async () => { throw new AppError('x', { status: 500, code: 'INTERNAL_ERROR' }); });
    const again = createSupportWriteTransport({ transport: { post: failing }, getAuth: () => ({ status: 'anonymous', generation: 1 }) });
    expect((await failure(again.request('POST', '/support/cases', { body: OPEN_BODY, generation: 1 }))).code).toBe(ERROR_CODES.REQUEST_ABORTED);
  });

  it('no text of the request ever appears in an error the transport makes', async () => {
    const secret = 'RAHASIA-ISI-PESAN-123';
    const { transport } = setup({ answer: { status: 201, data: 'bad' } });
    const error = await failure(transport.request('POST', '/support/cases', { body: { ...OPEN_BODY, message: secret }, generation: 1 }));
    expect(JSON.stringify([error.message, error.code, String(error.cause?.message)])).not.toContain(secret);
  });
});

describe('the write API', () => {
  const reader = () => ({ listCases: vi.fn(async () => ({ items: [{ caseId: 9 }], total: 23 })), getCase: vi.fn(async () => thread()) });
  it('needs a transport and a reader; offers exactly four functions; replyCase checks the id first', async () => {
    expect(() => createSupportWriteApi({})).toThrow(TypeError);
    const { transport } = setup({ answer: { status: 201, data: created() } });
    expect(() => createSupportWriteApi({ writeTransport: transport })).toThrow(TypeError);
    const api = createSupportWriteApi({ writeTransport: transport, reader: reader() });
    expect(Object.keys(api).sort()).toEqual(['checkCase', 'checkCases', 'openCase', 'replyCase']);
    expect((await failure(api.replyCase({ caseId: 0, body: 'x', generation: 1 }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
  });
  it('openCase returns the case the SERVER made; the checks only read (page 1) and are dropped when the session changed', async () => {
    const { transport, post, state } = setup({ answer: { status: 201, data: created() } });
    const read = reader();
    const api = createSupportWriteApi({ writeTransport: transport, reader: read });
    expect((await api.openCase({ ...OPEN_BODY, generation: 1 })).caseId).toBe(9);
    expect(await api.checkCases({ generation: 1 })).toEqual({ items: [{ caseId: 9 }], total: 23 }); // one page, and the server's total: the caller says what it did not look at
    expect(read.listCases).toHaveBeenCalledWith({ page: 1, pageSize: 10, signal: undefined });
    expect(post).toHaveBeenCalledTimes(1);
    state.generation = 2;
    expect((await failure(api.checkCases({ generation: 1 }))).code).toBe(ERROR_CODES.REQUEST_ABORTED);
    expect((await failure(api.checkCase({ caseId: 4, generation: 1 }))).code).toBe(ERROR_CODES.REQUEST_ABORTED);
  });
});
