// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from './appError.js';
import { STAFF_OPS_WRITE_OPERATIONS, matchStaffOpsOperation } from './staffOpsWritePolicy.js';
import { createStaffOpsWriteApi } from './staffOpsWriteApi.js';
import { createStaffOpsWriteTransport } from './staffOpsWriteTransport.js';

/** Batch 21c: the Staff Ops write boundary: exactly two operations, sent once, never replayed, honest about what it can not know. */
const control = (extra = {}) => ({ serviceCode: 'ORDER_SUBMISSION', enabled: false, lastChange: { action: 'DISABLE', effectiveAt: '2026-12-20T01:00:00Z', expiresAt: null, reason: 'Insiden 12: umpan basi' }, ...extra });
const event = (extra = {}) => ({ outboxEventId: 9, aggregateType: 'notification', aggregateKey: 'REF-1', eventType: 'NOTIFICATION_EMAIL', dedupeKey: 'k:1', status: 'RETRY', attemptCount: 0, lastErrorCode: null, lastAttemptAt: null, availableAt: '2026-12-20T01:00:00Z', createdAt: '2026-12-20T00:00:00Z', ...extra });
const PUT_BODY = { action: 'DISABLE', reason: 'Insiden 12: umpan basi' };
const PUT_PATH = '/staff/ops/service-controls/ORDER_SUBMISSION';
const POST_BODY = { reason: 'SMTP pulih, efeknya belum terjadi' };

function setup({ put, post, auth = { status: 'authenticated', generation: 1 } } = {}) {
  const state = { ...auth };
  const calls = { put: vi.fn(put ?? (async () => ({ status: 200, data: control() }))), post: vi.fn(post ?? (async () => ({ status: 200, data: event() }))) };
  const transport = createStaffOpsWriteTransport({ transport: calls, getAuth: () => ({ ...state }) });
  return { transport, calls, state };
}
const failure = (promise) => promise.then(() => null, (error) => error);
const refused = (status, code = 'ROLE_REQUIRED') => new AppError('x', { status, code });

describe('the allowlist (closed: ten operations)', () => {
  it('names exactly the ten operations', () => {
    expect(STAFF_OPS_WRITE_OPERATIONS.map((operation) => [operation.name, operation.method])).toEqual([['changeServiceControl', 'PUT'], ['replayOutboxEvent', 'POST'], ['revokeRole', 'POST'], ['setUserStatus', 'PUT'], ['endSessions', 'POST'], ['openIncident', 'POST'], ['addIncidentStep', 'POST'], ['switchAssistant', 'PUT'], ['approveAssistant', 'POST'], ['approveLegalText', 'POST']]);
    expect(Object.isFrozen(STAFF_OPS_WRITE_OPERATIONS)).toBe(true);
  });

  it('matches only those method and path pairs, with a known service and plain positive ids', () => {
    expect(matchStaffOpsOperation('PUT', PUT_PATH)).toMatchObject({ param: 'ORDER_SUBMISSION' });
    expect(matchStaffOpsOperation('POST', '/staff/ops/outbox/12/replay')).toMatchObject({ param: 12 });
    for (const [method, path] of [
      ['POST', PUT_PATH], ['GET', PUT_PATH], ['DELETE', PUT_PATH], ['PATCH', PUT_PATH], ['PUT', '/staff/ops/outbox/12/replay'], ['PUT', '/staff/ops/service-controls'], ['PUT', '/staff/ops/service-controls/'],
      ['PUT', '/staff/ops/service-controls/COMPLIANCE'], ['PUT', '/staff/ops/service-controls/ai'], ['PUT', '/staff/ops/service-controls/AI?x=1'], ['PUT', '/staff/ops/service-controls/AI/'], ['PUT', '/staff/ops/service-controls/../x'], ['PUT', '/staff/ops/service-controls/__proto__'],
      ['POST', '/staff/ops/outbox/0/replay'], ['POST', '/staff/ops/outbox/-1/replay'], ['POST', '/staff/ops/outbox/01/replay'], ['POST', '/staff/ops/outbox/1.5/replay'], ['POST', '/staff/ops/outbox/abc/replay'], ['POST', '/staff/ops/outbox/99999999999999999/replay'],
      ['POST', '/staff/ops/outbox/12/replay?x=1'], ['POST', '/staff/ops/outbox/12/replay/'], ['POST', '/staff/ops/outbox/12'], ['POST', '/staff/ops/outbox/dead'], ['POST', '/staff/ops/outbox/12/delete'],
      ['POST', '/staff/support/cases/1/messages'], ['POST', '/staff/moderation/queue'], ['PUT', '/staff/research/documents/1'], ['PUT', '/me/profile'], ['POST', '/orders'], ['POST', '/support/cases'], ['PUT', '/posts/1'],
      ['put', PUT_PATH], [null, PUT_PATH], ['PUT', null], ['PUT', 5], ['PUT', `${PUT_PATH}${'a'.repeat(200)}`],
    ]) expect(matchStaffOpsOperation(method, path), `${method} ${path}`).toBeNull();
  });
});

describe('what is refused BEFORE anything is sent', () => {
  it.each([
    ['GET', PUT_PATH, { body: PUT_BODY, generation: 1 }],
    ['PUT', '/staff/support/cases/1', { body: PUT_BODY, generation: 1 }],
    ['PUT', PUT_PATH, { body: { ...PUT_BODY, extra: 1 }, generation: 1 }],
    ['PUT', PUT_PATH, { body: { action: 'PAUSE', reason: PUT_BODY.reason }, generation: 1 }],
    ['PUT', PUT_PATH, { body: { action: 'DISABLE', reason: 'pendek' }, generation: 1 }],
    ['PUT', PUT_PATH, { body: { action: 'DISABLE', reason: '  Insiden 12: umpan basi  ' }, generation: 1 }], // the reason must already be what the server reads
    ['PUT', PUT_PATH, { body: { action: 'ENABLE', reason: PUT_BODY.reason, expiresAt: '2026-12-21T00:00:00Z' }, generation: 1 }],
    ['PUT', PUT_PATH, { body: { action: 'DISABLE', reason: PUT_BODY.reason, expiresAt: 'besok' }, generation: 1 }],
    ['PUT', PUT_PATH, { body: PUT_BODY }],
    ['PUT', PUT_PATH, { body: PUT_BODY, generation: -1 }],
    ['PUT', PUT_PATH, { body: PUT_BODY, generation: 1, headers: { 'Idempotency-Key': 'x' } }],
    ['PUT', PUT_PATH, { body: PUT_BODY, generation: 1, idempotencyKey: 'x' }],
    ['PUT', PUT_PATH, { body: PUT_BODY, generation: 1, replay: 'safe' }],
    ['PUT', PUT_PATH, { body: PUT_BODY, generation: 1, auth: 'none' }],
    ['PUT', PUT_PATH, { body: PUT_BODY, generation: 1, query: { x: 1 } }],
    ['PUT', PUT_PATH, { body: PUT_BODY, generation: 1, signal: {} }],
    ['POST', '/staff/ops/outbox/9/replay', { body: { reason: 'pendek' }, generation: 1 }],
    ['POST', '/staff/ops/outbox/9/replay', { body: { reason: POST_BODY.reason, force: true }, generation: 1 }],
    ['POST', '/staff/ops/outbox/9/replay', { body: {}, generation: 1 }],
    ['POST', '/staff/ops/outbox/9/replay', { body: null, generation: 1 }],
    ['POST', '/staff/ops/outbox/9/replay', 'texto'],
    ['POST', '/staff/ops/outbox/9/replay', null],
  ])('%s %s %j is INVALID_REQUEST and sends nothing', async (method, path, input) => {
    const { transport, calls } = setup();
    const error = await failure(transport.request(method, path, input));
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(calls.put).not.toHaveBeenCalled();
    expect(calls.post).not.toHaveBeenCalled();
  });

  it('refuses a request when the session is not the generation it started under (sent: false, not uncertain)', async () => {
    const { transport, calls } = setup({ auth: { status: 'authenticated', generation: 2 } });
    const error = await failure(transport.request('PUT', PUT_PATH, { body: PUT_BODY, generation: 1 }));
    expect(error).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: false });
    expect((await failure(setup({ auth: { status: 'anonymous', generation: 1 } }).transport.request('PUT', PUT_PATH, { body: PUT_BODY, generation: 1 }))).code).toBe(ERROR_CODES.REQUEST_ABORTED);
    expect(calls.put).not.toHaveBeenCalled();
  });

  it('needs a transport with put and post, and a getAuth', () => {
    expect(() => createStaffOpsWriteTransport({ transport: { post: vi.fn() }, getAuth: () => ({}) })).toThrow(TypeError);
    expect(() => createStaffOpsWriteTransport({ transport: { put: vi.fn(), post: vi.fn() } })).toThrow(TypeError);
    expect(() => createStaffOpsWriteTransport()).toThrow(TypeError);
  });
});

describe('what is sent', () => {
  it('sends a PUT once, with the Bearer option, replay never, the generation, no header and no Idempotency-Key, and returns the switch the server holds', async () => {
    const { transport, calls } = setup();
    const result = await transport.request('PUT', PUT_PATH, { body: PUT_BODY, generation: 1 });
    expect(result).toMatchObject({ operation: 'changeServiceControl', status: 200, data: { serviceCode: 'ORDER_SUBMISSION', enabled: false } });
    expect(calls.put).toHaveBeenCalledTimes(1);
    expect(calls.put).toHaveBeenCalledWith(PUT_PATH, PUT_BODY, { auth: 'bearer', replay: 'never', generation: 1 });
    expect(calls.post).not.toHaveBeenCalled();
    expect(JSON.stringify(calls.put.mock.calls)).not.toMatch(/idempotency|headers/i);
  });

  it('sends a POST once with the same options and returns the event, now RETRY', async () => {
    const { transport, calls } = setup();
    const result = await transport.request('POST', '/staff/ops/outbox/9/replay', { body: POST_BODY, generation: 1 });
    expect(result.data).toMatchObject({ outboxEventId: 9, status: 'RETRY' });
    expect(calls.post).toHaveBeenCalledWith('/staff/ops/outbox/9/replay', POST_BODY, { auth: 'bearer', replay: 'never', generation: 1 });
    expect(calls.put).not.toHaveBeenCalled();
  });

  it('shares ONE request among identical calls while one is on the wire (a double click), and sends again only after it ended and a new decision is made', async () => {
    let release;
    const { transport, calls } = setup({ put: () => new Promise((resolve) => { release = () => resolve({ status: 200, data: control() }); }) });
    const first = transport.request('PUT', PUT_PATH, { body: PUT_BODY, generation: 1 });
    const second = transport.request('PUT', PUT_PATH, { body: PUT_BODY, generation: 1 });
    release();
    await Promise.all([first, second]);
    expect(calls.put).toHaveBeenCalledTimes(1);
    calls.put.mockImplementation(async () => ({ status: 200, data: control() }));
    await transport.request('PUT', PUT_PATH, { body: PUT_BODY, generation: 1 });
    expect(calls.put).toHaveBeenCalledTimes(2);
  });
});

describe('what a failure means: refused, or uncertain', () => {
  it.each([[400, 'VALIDATION_FAILED'], [401, 'TOKEN_EXPIRED'], [403, 'ROLE_REQUIRED']])('a PUT refused with the documented %i is NOT uncertain: nothing was done', async (status, code) => {
    const { transport } = setup({ put: async () => { throw refused(status, code); } });
    expect(await failure(transport.request('PUT', PUT_PATH, { body: PUT_BODY, generation: 1 }))).toMatchObject({ status, outcomeUncertain: false });
  });

  it.each([[404, 'OUTBOX_EVENT_NOT_FOUND'], [409, 'OUTBOX_EVENT_NOT_DEAD'], [400, 'VALIDATION_FAILED'], [403, 'MFA_REQUIRED']])('a POST refused with the documented %i is NOT uncertain', async (status, code) => {
    const { transport } = setup({ post: async () => { throw refused(status, code); } });
    expect(await failure(transport.request('POST', '/staff/ops/outbox/9/replay', { body: POST_BODY, generation: 1 }))).toMatchObject({ status, outcomeUncertain: false });
  });

  it.each([[500], [502], [503], [504], [429], [418]])('a PUT that ends with the status %i (not documented for it) is UNCERTAIN: the server may have saved it', async (status) => {
    const { transport } = setup({ put: async () => { throw refused(status, 'INTERNAL_ERROR'); } });
    expect(await failure(transport.request('PUT', PUT_PATH, { body: PUT_BODY, generation: 1 }))).toMatchObject({ status, outcomeUncertain: true });
  });

  it('a 404 or a 409 on a PUT is not documented for it, so it is uncertain too', async () => {
    for (const status of [404, 409]) {
      const { transport } = setup({ put: async () => { throw refused(status, 'X'); } });
      expect((await failure(transport.request('PUT', PUT_PATH, { body: PUT_BODY, generation: 1 }))).outcomeUncertain, String(status)).toBe(true);
    }
  });

  it('a lost connection keeps the mark the HTTP client gave it (uncertain), and is not sent again', async () => {
    const lost = new AppError('x', { code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true });
    const { transport, calls } = setup({ post: async () => { throw lost; } });
    expect(await failure(transport.request('POST', '/staff/ops/outbox/9/replay', { body: POST_BODY, generation: 1 }))).toMatchObject({ code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true });
    expect(calls.post).toHaveBeenCalledTimes(1);
  });

  it('a success that is not what was asked is INVALID_RESPONSE and uncertain (another service, the wrong action, another event, a DEAD event, a body that is not an object, another status)', async () => {
    const cases = [
      ['PUT', PUT_PATH, PUT_BODY, { status: 200, data: control({ serviceCode: 'AI' }) }],
      ['PUT', PUT_PATH, PUT_BODY, { status: 200, data: control({ enabled: true }) }],
      ['PUT', PUT_PATH, PUT_BODY, { status: 200, data: control({ lastChange: { action: 'ENABLE', effectiveAt: '2026-12-20T01:00:00Z', expiresAt: null, reason: PUT_BODY.reason } }) }],
      ['PUT', PUT_PATH, PUT_BODY, { status: 200, data: control({ lastChange: { action: 'DISABLE', effectiveAt: '2026-12-20T01:00:00Z', expiresAt: null, reason: 'Alasan lain sama sekali' } }) }],
      ['PUT', PUT_PATH, PUT_BODY, { status: 200, data: control({ lastChange: null }) }],
      ['PUT', PUT_PATH, PUT_BODY, { status: 200, data: 'ok' }],
      ['PUT', PUT_PATH, PUT_BODY, { status: 200, data: {} }],
      ['PUT', PUT_PATH, PUT_BODY, { status: 204, data: null }],
      ['POST', '/staff/ops/outbox/9/replay', POST_BODY, { status: 200, data: event({ outboxEventId: 10 }) }],
      ['POST', '/staff/ops/outbox/9/replay', POST_BODY, { status: 200, data: event({ status: 'DEAD' }) }],
      ['POST', '/staff/ops/outbox/9/replay', POST_BODY, { status: 200, data: event({ status: 'PUBLISHED' }) }],
      ['POST', '/staff/ops/outbox/9/replay', POST_BODY, { status: 200, data: null }],
      ['POST', '/staff/ops/outbox/9/replay', POST_BODY, { status: 201, data: event() }],
    ];
    for (const [method, path, body, answer] of cases) {
      const { transport } = setup({ put: async () => answer, post: async () => answer });
      const error = await failure(transport.request(method, path, { body, generation: 1 }));
      expect(error, JSON.stringify(answer)).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
    }
  });

  it('an ENABLE is read as on: the answer of a PUT enable that says "off" is refused', async () => {
    const { transport } = setup({ put: async () => ({ status: 200, data: control({ enabled: false, lastChange: { action: 'ENABLE', effectiveAt: '2026-12-20T01:00:00Z', expiresAt: null, reason: 'Insiden selesai, aman' } }) }) });
    expect(await failure(transport.request('PUT', PUT_PATH, { body: { action: 'ENABLE', reason: 'Insiden selesai, aman' }, generation: 1 }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
  });
});

describe('the session changes while the request is on the wire', () => {
  it('discards the answer and says it was sent (uncertain), never applying it to the new session', async () => {
    let release;
    const { transport, state } = setup({ put: () => new Promise((resolve) => { release = () => resolve({ status: 200, data: control() }); }) });
    const pending = failure(transport.request('PUT', PUT_PATH, { body: PUT_BODY, generation: 1 }));
    state.generation = 2;
    release();
    expect(await pending).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: true });
  });

  it('discards a failure that arrives after the session changed (a refused write of the old session is still discarded)', async () => {
    let fail;
    const { transport, state } = setup({ post: () => new Promise((_resolve, reject) => { fail = () => reject(refused(409, 'OUTBOX_EVENT_NOT_DEAD')); }) });
    const pending = failure(transport.request('POST', '/staff/ops/outbox/9/replay', { body: POST_BODY, generation: 1 }));
    state.status = 'anonymous';
    fail();
    expect(await pending).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
  });
});

describe('the write API', () => {
  it('sends the switch and the replay through the transport, once each, and refuses a bad service or id before the transport', async () => {
    const { transport, calls } = setup();
    const api = createStaffOpsWriteApi({ writeTransport: transport });
    await expect(api.changeServiceControl({ serviceCode: 'ORDER_SUBMISSION', ...PUT_BODY, generation: 1 })).resolves.toMatchObject({ enabled: false });
    await expect(api.replayOutboxEvent({ outboxEventId: 9, ...POST_BODY, generation: 1 })).resolves.toMatchObject({ status: 'RETRY' });
    expect(calls.put).toHaveBeenCalledTimes(1);
    expect(calls.post).toHaveBeenCalledTimes(1);
    for (const input of [{ serviceCode: 'COMPLIANCE', ...PUT_BODY, generation: 1 }, { serviceCode: undefined, ...PUT_BODY, generation: 1 }, { serviceCode: '../x', ...PUT_BODY, generation: 1 }]) {
      expect((await failure(api.changeServiceControl(input))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    }
    for (const id of [0, -1, 1.5, '9', null, undefined, Number.MAX_SAFE_INTEGER + 2]) expect((await failure(api.replayOutboxEvent({ outboxEventId: id, ...POST_BODY, generation: 1 }))).code, String(id)).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(calls.put).toHaveBeenCalledTimes(1);
    expect(calls.post).toHaveBeenCalledTimes(1);
    expect(() => createStaffOpsWriteApi({})).toThrow(TypeError);
  });
});
