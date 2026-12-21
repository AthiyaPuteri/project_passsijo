// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from './appError.js';
import { STAFF_SUPPORT_WRITE_OPERATIONS, matchStaffSupportOperation } from './staffSupportWritePolicy.js';
import { createStaffSupportWriteApi } from './staffSupportWriteApi.js';
import { createStaffSupportWriteTransport } from './staffSupportWriteTransport.js';
import { createStaffSupportApi } from './staffSupportApi.js';

/** Batch 21d: the Staff Support write boundary: exactly three POSTs, sent once, never replayed, honest about what it can not know. */
const msg = (messageId, extra = {}) => ({ messageId, authorType: 'STAFF', authorUsername: 'sinta_ops', visibility: 'CUSTOMER', body: 'Halo', createdAt: '2026-12-13T01:00:00Z', ...extra });
const kase = (extra = {}) => ({
  caseId: 5, caseNumber: 'SUP-20261213-ABC234', subject: 'Judul', category: 'TRADING', priority: 'NORMAL', status: 'ASSIGNED', orderId: null, paperTransferId: null, openedAt: '2026-12-13T01:00:00Z', firstResponseDueAt: null,
  firstRespondedAt: null, resolvedAt: null, customer: { userId: 9, username: 'n' }, assignedTo: { userId: 3, username: 'sinta_ops' }, resolutionDueAt: null, slaPolicyVersion: null, messages: [msg(1, { authorType: 'CUSTOMER', authorUsername: 'n' })], ...extra,
});
const PATH = (action) => `/staff/support/cases/5/${action}`;
const REPLY = { body: 'Harga limit Anda di bawah harga pasar.', visibility: 'CUSTOMER' };
const NOTE = { note: 'Kasus selesai, terima kasih sudah menunggu.' };
const answers = {
  assign: { status: 200, data: kase() },
  messages: { status: 201, data: kase({ messages: [msg(1), msg(2, { body: REPLY.body })] }) },
  resolve: { status: 200, data: kase({ status: 'RESOLVED', resolvedAt: '2026-12-13T02:00:00Z', messages: [msg(1), msg(2, { body: NOTE.note })] }) },
};

function setup({ post, auth = { status: 'authenticated', generation: 1 } } = {}) {
  const state = { ...auth };
  const calls = { post: vi.fn(post ?? (async (path) => answers[path.split('/').at(-1)])) };
  const transport = createStaffSupportWriteTransport({ transport: calls, getAuth: () => ({ ...state }) });
  return { transport, calls, state };
}
const failure = (promise) => promise.then(() => null, (error) => error);
const refused = (status, code = 'CASE_NOT_ASSIGNED_TO_YOU') => new AppError('x', { status, code });

describe('the allowlist (closed: three POSTs)', () => {
  it('names exactly assignCase, postMessage and resolveCase', () => {
    expect(STAFF_SUPPORT_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['assignCase', 'postMessage', 'resolveCase']);
    expect(Object.isFrozen(STAFF_SUPPORT_WRITE_OPERATIONS)).toBe(true);
  });

  it('matches only POST on the three paths with a plain positive id', () => {
    for (const action of ['assign', 'messages', 'resolve']) expect(matchStaffSupportOperation('POST', PATH(action))).toMatchObject({ caseId: 5 });
    for (const [method, path] of [
      ['GET', PATH('assign')], ['PUT', PATH('assign')], ['PATCH', PATH('messages')], ['DELETE', PATH('resolve')], ['post', PATH('assign')], [null, PATH('assign')],
      ['POST', '/staff/support/cases/5'], ['POST', '/staff/support/cases'], ['POST', '/staff/support/cases/5/reopen'], ['POST', '/staff/support/cases/5/close'], ['POST', '/staff/support/cases/5/reassign'], ['POST', '/staff/support/cases/5/assign/'],
      ['POST', '/staff/support/cases/5/assign?x=1'], ['POST', '/staff/support/cases/0/assign'], ['POST', '/staff/support/cases/-1/assign'], ['POST', '/staff/support/cases/01/assign'], ['POST', '/staff/support/cases/1.5/assign'],
      ['POST', '/staff/support/cases/abc/assign'], ['POST', '/staff/support/cases/99999999999999999/assign'], ['POST', '/staff/support/cases/../ops/assign'], ['POST', '//staff/support/cases/5/assign'],
      ['POST', '/support/cases/5/messages'], ['POST', '/support/cases'], ['POST', '/staff/ops/outbox/5/replay'], ['POST', '/staff/moderation/queue'], ['POST', '/orders'], ['POST', PATH('assign') + 'a'.repeat(200)],
    ]) expect(matchStaffSupportOperation(method, path), `${method} ${path}`).toBeNull();
  });
});

describe('what is refused BEFORE anything is sent', () => {
  it.each([
    ['GET', PATH('assign'), { generation: 1 }],
    ['POST', '/support/cases/5/messages', { body: { body: 'x' }, generation: 1 }],
    ['POST', PATH('assign'), { body: {}, generation: 1 }],
    ['POST', PATH('assign'), { body: null, generation: 1 }],
    ['POST', PATH('assign'), { generation: 1, headers: { 'Idempotency-Key': 'x' } }],
    ['POST', PATH('assign'), { generation: 1, idempotencyKey: 'x' }],
    ['POST', PATH('assign'), { generation: 1, replay: 'safe' }],
    ['POST', PATH('assign'), { generation: 1, query: { a: 1 } }],
    ['POST', PATH('assign'), {}],
    ['POST', PATH('assign'), { generation: -1 }],
    ['POST', PATH('assign'), { generation: 1, signal: {} }],
    ['POST', PATH('messages'), { body: { ...REPLY, extra: 1 }, generation: 1 }],
    ['POST', PATH('messages'), { body: { body: 'x' }, generation: 1 }],
    ['POST', PATH('messages'), { body: { body: 'x', visibility: 'PUBLIC' }, generation: 1 }],
    ['POST', PATH('messages'), { body: { body: '', visibility: 'CUSTOMER' }, generation: 1 }],
    ['POST', PATH('messages'), { body: { body: '  belum dibersihkan  ', visibility: 'CUSTOMER' }, generation: 1 }],
    ['POST', PATH('messages'), { body: { body: 'a'.repeat(4001), visibility: 'INTERNAL' }, generation: 1 }],
    ['POST', PATH('messages'), { generation: 1 }],
    ['POST', PATH('resolve'), { body: { note: 'pendek' }, generation: 1 }],
    ['POST', PATH('resolve'), { body: { ...NOTE, visibility: 'INTERNAL' }, generation: 1 }],
    ['POST', PATH('resolve'), { body: { body: NOTE.note }, generation: 1 }],
    ['POST', PATH('resolve'), 'texto'],
    ['POST', PATH('resolve'), null],
  ])('%s %s %j is INVALID_REQUEST and sends nothing', async (method, path, input) => {
    const { transport, calls } = setup();
    const error = await failure(transport.request(method, path, input));
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(calls.post).not.toHaveBeenCalled();
  });

  it('refuses a request when the session is not the generation it started under (sent: false, not uncertain)', async () => {
    const { transport, calls } = setup({ auth: { status: 'authenticated', generation: 2 } });
    expect(await failure(transport.request('POST', PATH('assign'), { generation: 1 }))).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: false });
    expect(calls.post).not.toHaveBeenCalled();
  });

  it('needs a transport with post and a getAuth; offers no put, delete or patch', () => {
    expect(() => createStaffSupportWriteTransport({ transport: {}, getAuth: () => ({}) })).toThrow(TypeError);
    expect(() => createStaffSupportWriteTransport({ transport: { post: vi.fn() } })).toThrow(TypeError);
    expect(Object.keys(setup().transport).sort()).toEqual(['isCurrent', 'request']);
  });
});

describe('what is sent', () => {
  it.each([['assign', undefined, 'assignCase'], ['messages', REPLY, 'postMessage'], ['resolve', NOTE, 'resolveCase']])('%s: ONE POST with the Bearer option, replay never, the generation, no header and no Idempotency-Key, and the case the server holds', async (action, body, name) => {
    const { transport, calls } = setup();
    const result = await transport.request('POST', PATH(action), { ...(body === undefined ? {} : { body }), generation: 1 });
    expect(result).toMatchObject({ operation: name, data: { caseId: 5 } });
    expect(calls.post).toHaveBeenCalledTimes(1);
    expect(calls.post).toHaveBeenCalledWith(PATH(action), body, { auth: 'bearer', replay: 'never', generation: 1 });
    expect(JSON.stringify(calls.post.mock.calls)).not.toMatch(/idempotency|headers/i);
  });

  it('shares ONE request among identical calls while one is on the wire (a double click) and sends again only after it ended', async () => {
    let release;
    const { transport, calls } = setup({ post: () => new Promise((resolve) => { release = () => resolve(answers.assign); }) });
    const first = transport.request('POST', PATH('assign'), { generation: 1 });
    const second = transport.request('POST', PATH('assign'), { generation: 1 });
    release();
    await Promise.all([first, second]);
    expect(calls.post).toHaveBeenCalledTimes(1);
    calls.post.mockImplementation(async () => answers.assign);
    await transport.request('POST', PATH('assign'), { generation: 1 });
    expect(calls.post).toHaveBeenCalledTimes(2);
  });
});

describe('what a failure means: refused, or uncertain', () => {
  it.each([[400], [401], [403], [404], [409]])('a documented %i is NOT uncertain: nothing was done', async (status) => {
    for (const action of ['assign', 'messages', 'resolve']) {
      const { transport } = setup({ post: async () => { throw refused(status); } });
      const body = { assign: undefined, messages: REPLY, resolve: NOTE }[action];
      expect(await failure(transport.request('POST', PATH(action), { ...(body === undefined ? {} : { body }), generation: 1 }))).toMatchObject({ status, outcomeUncertain: false });
    }
  });

  it.each([[500], [502], [503], [504], [429], [418]])('a %i is UNCERTAIN: the server may have saved it', async (status) => {
    const { transport } = setup({ post: async () => { throw refused(status, 'INTERNAL_ERROR'); } });
    expect(await failure(transport.request('POST', PATH('messages'), { body: REPLY, generation: 1 }))).toMatchObject({ status, outcomeUncertain: true });
  });

  it('a lost connection keeps the mark of the HTTP client (uncertain) and is not sent again', async () => {
    const { transport, calls } = setup({ post: async () => { throw new AppError('x', { code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true }); } });
    expect(await failure(transport.request('POST', PATH('resolve'), { body: NOTE, generation: 1 }))).toMatchObject({ code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true });
    expect(calls.post).toHaveBeenCalledTimes(1);
  });

  it('a success that is not what was asked is INVALID_RESPONSE and uncertain: another case, a message that is not the one written, another visibility, a case not resolved, another status code, a body that is not a case', async () => {
    const cases = [
      ['assign', undefined, { status: 200, data: kase({ caseId: 6 }) }],
      ['assign', undefined, { status: 200, data: kase({ status: 'OPEN', assignedTo: null }) }],
      ['assign', undefined, { status: 201, data: kase() }],
      ['assign', undefined, { status: 200, data: {} }],
      ['assign', undefined, { status: 200, data: null }],
      ['messages', REPLY, { status: 201, data: kase({ messages: [msg(1), msg(2, { body: 'Teks lain' })] }) }],
      ['messages', REPLY, { status: 201, data: kase({ messages: [msg(1), msg(2, { body: REPLY.body, visibility: 'INTERNAL' })] }) }],
      ['messages', { body: 'Catatan', visibility: 'INTERNAL' }, { status: 201, data: kase({ messages: [msg(1), msg(2, { body: 'Catatan', visibility: 'CUSTOMER' })] }) }],
      ['messages', REPLY, { status: 201, data: kase({ messages: [msg(1, { authorType: 'CUSTOMER' })] }) }],
      ['messages', REPLY, { status: 200, data: answers.messages.data }],
      ['messages', REPLY, { status: 201, data: kase({ messages: [msg(1), msg(2, { body: REPLY.body, visibility: 'PUBLIK' })] }) }],
      ['resolve', NOTE, { status: 200, data: kase({ messages: [msg(1), msg(2, { body: NOTE.note })] }) }],
      ['resolve', NOTE, { status: 200, data: kase({ status: 'RESOLVED', resolvedAt: null, messages: [msg(1), msg(2, { body: NOTE.note })] }) }],
      ['resolve', NOTE, { status: 200, data: kase({ status: 'RESOLVED', resolvedAt: '2026-12-13T02:00:00Z', messages: [msg(1), msg(2, { body: NOTE.note, visibility: 'INTERNAL' })] }) }],
      ['resolve', NOTE, { status: 200, data: kase({ status: 'RESOLVED', resolvedAt: '2026-12-13T02:00:00Z', messages: [msg(1), msg(2, { body: 'Lain' })] }) }],
    ];
    for (const [action, body, answer] of cases) {
      const { transport } = setup({ post: async () => answer });
      const error = await failure(transport.request('POST', PATH(action), { ...(body === undefined ? {} : { body }), generation: 1 }));
      expect(error, `${action} ${JSON.stringify(answer).slice(0, 80)}`).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
      expect(String(error.message)).not.toContain(REPLY.body); // the text of a message is never in an error
    }
  });
});

describe('the session changes while the request is on the wire', () => {
  it('discards the answer and says it was sent (uncertain), never applying it to the new session', async () => {
    let release;
    const { transport, state } = setup({ post: () => new Promise((resolve) => { release = () => resolve(answers.assign); }) });
    const pending = failure(transport.request('POST', PATH('assign'), { generation: 1 }));
    state.generation = 2;
    release();
    expect(await pending).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: true });
  });

  it('discards a failure that arrives after the session changed', async () => {
    let fail;
    const { transport, state } = setup({ post: () => new Promise((_resolve, reject) => { fail = () => reject(refused(409, 'CASE_NOT_ASSIGNABLE')); }) });
    const pending = failure(transport.request('POST', PATH('assign'), { generation: 1 }));
    state.status = 'anonymous';
    fail();
    expect(await pending).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
  });
});

describe('the write API and the read API', () => {
  it('sends each write once through the transport and refuses a bad id before it', async () => {
    const { transport, calls } = setup();
    const api = createStaffSupportWriteApi({ writeTransport: transport });
    await expect(api.assignCase({ caseId: 5, generation: 1 })).resolves.toMatchObject({ status: 'ASSIGNED' });
    await expect(api.postMessage({ caseId: 5, ...REPLY, generation: 1 })).resolves.toMatchObject({ caseId: 5 });
    await expect(api.resolveCase({ caseId: 5, ...NOTE, generation: 1 })).resolves.toMatchObject({ status: 'RESOLVED' });
    expect(calls.post).toHaveBeenCalledTimes(3);
    for (const id of [0, -1, 1.5, '5', null, undefined]) {
      expect((await failure(api.assignCase({ caseId: id, generation: 1 }))).code, String(id)).toBe(ERROR_CODES.INVALID_REQUEST);
      expect((await failure(api.postMessage({ caseId: id, ...REPLY, generation: 1 }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
      expect((await failure(api.resolveCase({ caseId: id, ...NOTE, generation: 1 }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    }
    expect(calls.post).toHaveBeenCalledTimes(3);
    expect(() => createStaffSupportWriteApi({})).toThrow(TypeError);
  });

  it('the read API asks the exact path and query, validates the answer, and a bad scope or id is refused before the transport', async () => {
    const get = vi.fn(async (path) => (path.endsWith('/cases') ? { data: { data: [], page: 1, pageSize: 20, total: 0, scope: 'queue' } } : { data: kase() }));
    const api = createStaffSupportApi({ get });
    await expect(api.listCases({ scope: 'queue' })).resolves.toMatchObject({ items: [], total: 0 });
    expect(get).toHaveBeenCalledWith('/staff/support/cases', { signal: undefined, query: { scope: 'queue', page: 1, pageSize: 20 } });
    await expect(api.getCase({ caseId: 5 })).resolves.toMatchObject({ caseId: 5 });
    expect(get).toHaveBeenLastCalledWith('/staff/support/cases/5', { signal: undefined });
    for (const bad of [() => api.listCases({ scope: 'semua' }), () => api.listCases({ page: 0 }), () => api.listCases({ pageSize: 101 }), () => api.getCase({ caseId: 0 }), () => api.getCase({ caseId: '5' })]) expect((await failure(bad())).code).toBe(ERROR_CODES.INVALID_REQUEST);
    const wrong = createStaffSupportApi({ get: async () => ({ data: { data: [], page: 1, pageSize: 20, total: 0, scope: 'all' } }) });
    expect((await failure(wrong.listCases({ scope: 'queue' }))).code).toBe(ERROR_CODES.INVALID_RESPONSE);
    const leaky = createStaffSupportApi({ get: async () => ({ data: kase({ messages: [msg(1, { visibility: 'PUBLIK', body: 'RAHASIA' })] }) }) });
    const error = await failure(leaky.getCase({ caseId: 5 }));
    expect(error.code).toBe(ERROR_CODES.INVALID_RESPONSE);
    expect(JSON.stringify([error.message])).not.toContain('RAHASIA');
  });
});
