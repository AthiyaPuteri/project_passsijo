// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';
import { authClock, createSession, findMockUserByUsername, issueAccessToken, resetAuthMock, revokeSession, setStaffGrantsForTests } from './auth/index.js';
import { setOutboxEventStatusForTests, setServiceControlForTests, setStaffOpsFaultForTests, staffOpsWritesForTests } from './staffOpsState.js';

/**
 * Batch 21c: the Staff Ops routes of the MOCK (handlers/staffOps.js) for every identity and all five operations, through a real HTTP client. It documents the behaviour of the MOCK, which follows the order of the backend (authenticate,
 * requireStaffRole, validate, then the per-service role; backend/src/modules/ops/*.routes.js, read only). It is not a statement about the real backend.
 */
setupMockServer();
const client = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
afterEach(() => resetAuthMock());

const as = (token) => (token === null ? {} : { headers: { Authorization: `Bearer ${token}` } });
const outcome = (promise) => promise.then((answer) => ({ status: answer.status, data: answer.data }), (error) => ({ status: error.status ?? 'network', code: error.code, details: error.details }));
const signIn = (username, { mfaVerified = true } = {}) => {
  const user = findMockUserByUsername(username);
  const session = createSession({ userId: user.userId, mfaVerified });
  return { token: issueAccessToken(session.sessionId).token, sessionId: session.sessionId, userId: user.userId };
};
const controls = (token) => outcome(client.get('/staff/ops/service-controls', as(token)));
const change = (token, code, body) => outcome(client.put(`/staff/ops/service-controls/${code}`, body, as(token)));
const dead = (token, query = {}) => outcome(client.get('/staff/ops/outbox/dead', { ...as(token), query }));
const replay = (token, id, body = { reason: 'SMTP pulih, efeknya belum terjadi' }) => outcome(client.post(`/staff/ops/outbox/${id}/replay`, body, as(token)));
const status = (token) => outcome(client.get('/staff/ops/status', as(token)));
const DISABLE = { action: 'DISABLE', reason: 'Insiden 12: umpan basi' };

describe('who may read what (GET)', () => {
  it.each([
    ['ops_trading_aji', { controls: 200, status: 200, dead: 200 }],
    ['ops_ai_maya', { controls: 200, status: 403, dead: 403 }],
    ['ops_keamanan_tio', { controls: 200, status: 200, dead: 200 }],
    ['admin_bayu', { controls: 200, status: 200, dead: 200 }],
    ['staf_multi_sari', { controls: 403, status: 403, dead: 403 }],
    ['moderator_dina', { controls: 403, status: 403, dead: 403 }],
    ['penerbit_hadi', { controls: 403, status: 403, dead: 403 }],
    ['sinta_ops', { controls: 403, status: 403, dead: 403 }],
    ['staf_lain', { controls: 403, status: 403, dead: 403 }],
    ['staf_semua_peran', { controls: 200, status: 200, dead: 200 }],
  ])('%s', async (username, expected) => {
    const { token } = signIn(username);
    expect([(await controls(token)).status, (await status(token)).status, (await dead(token)).status]).toEqual([expected.controls, expected.status, expected.dead]);
  });

  it('a 403 for a missing grant is ROLE_REQUIRED, with the roles the route needs', async () => {
    expect(await dead(signIn('ops_ai_maya').token)).toMatchObject({ status: 403, code: 'ROLE_REQUIRED' });
  });

  it('the six switches come in the order of the contract, with lastChange (null when never switched)', async () => {
    const { data } = await controls(signIn('admin_bayu').token);
    expect(data.environment).toBe('staging');
    expect(data.data.map((item) => item.serviceCode)).toEqual(['ORDER_SUBMISSION', 'SIMULATED_TRANSFERS', 'AI', 'COMMUNITY_POSTING', 'UPLOADS', 'MARKET_DATA']);
    expect(data.data[0]).toEqual({ serviceCode: 'ORDER_SUBMISSION', enabled: true, lastChange: null });
    expect(data.data[3]).toMatchObject({ serviceCode: 'COMMUNITY_POSTING', enabled: false, lastChange: { action: 'DISABLE' } });
  });
});

describe('who may write (PUT, POST): the matrix of the backend', () => {
  it.each([
    ['ops_trading_aji', { ORDER_SUBMISSION: 200, SIMULATED_TRANSFERS: 200, MARKET_DATA: 200, AI: 403, COMMUNITY_POSTING: 403, UPLOADS: 403 }, true],
    ['ops_ai_maya', { ORDER_SUBMISSION: 403, SIMULATED_TRANSFERS: 403, MARKET_DATA: 403, AI: 200, COMMUNITY_POSTING: 403, UPLOADS: 403 }, false],
    ['ops_keamanan_tio', { ORDER_SUBMISSION: 200, SIMULATED_TRANSFERS: 200, MARKET_DATA: 200, AI: 200, COMMUNITY_POSTING: 200, UPLOADS: 200 }, false],
    ['admin_bayu', { ORDER_SUBMISSION: 200, SIMULATED_TRANSFERS: 200, MARKET_DATA: 200, AI: 200, COMMUNITY_POSTING: 200, UPLOADS: 200 }, true],
  ])('%s switches only what the grant allows, and replays only if TRADING_OPS or ADMIN', async (username, expected, mayReplay) => {
    const { token } = signIn(username);
    for (const [code, status] of Object.entries(expected)) expect((await change(token, code, DISABLE)).status, `${username} ${code}`).toBe(status);
    expect((await replay(token, 501)).status).toBe(mayReplay ? 200 : 403);
  });

  it('AI_OPS can not touch ORDER_SUBMISSION, TRADING_OPS can not touch AI, SECURITY_OPS can look at the queue but not replay, ADMIN can replay', async () => {
    expect(await change(signIn('ops_ai_maya').token, 'ORDER_SUBMISSION', DISABLE)).toMatchObject({ status: 403, code: 'ROLE_REQUIRED' });
    expect(await change(signIn('ops_trading_aji').token, 'AI', DISABLE)).toMatchObject({ status: 403, code: 'ROLE_REQUIRED' });
    expect(await dead(signIn('ops_keamanan_tio').token)).toMatchObject({ status: 200 });
    expect(await replay(signIn('ops_keamanan_tio').token, 501)).toMatchObject({ status: 403, code: 'ROLE_REQUIRED' });
    expect(await replay(signIn('admin_bayu').token, 501)).toMatchObject({ status: 200 });
    expect(staffOpsWritesForTests()).toEqual([{ operation: 'replayOutboxEvent', target: 501 }]); // the refused ones changed nothing
  });

  it('a user with several grants has the union: SUPPORT and TRADING_OPS may switch ORDER_SUBMISSION and replay, but not AI', async () => {
    const sari = signIn('staf_multi_sari');
    setStaffGrantsForTests(sari.userId, [{ code: 'SUPPORT', expiresAt: null }, { code: 'TRADING_OPS', expiresAt: null }]);
    expect((await change(sari.token, 'ORDER_SUBMISSION', DISABLE)).status).toBe(200);
    expect((await change(sari.token, 'AI', DISABLE)).status).toBe(403);
    expect((await replay(sari.token, 502)).status).toBe(200);
  });

  it('nobody else may write: SUPPORT, MODERATOR, RESEARCH_PUBLISHER, COMPLIANCE', async () => {
    for (const username of ['sinta_ops', 'moderator_dina', 'penerbit_hadi', 'staf_lain']) {
      const { token } = signIn(username);
      expect((await change(token, 'AI', DISABLE)).status, username).toBe(403);
      expect((await replay(token, 501)).status, username).toBe(403);
    }
    expect(staffOpsWritesForTests()).toEqual([]);
  });
});

describe('the gate comes first, on all five operations', () => {
  const all = (token) => [() => status(token), () => controls(token), () => dead(token), () => change(token, 'AI', DISABLE), () => replay(token, 501)];

  it('anonymous 401 AUTH_REQUIRED; an unknown token (the sentinel included) 401 TOKEN_INVALID; an ended session 401 SESSION_ENDED; an expired token 401 TOKEN_EXPIRED', async () => {
    for (const call of all(null)) expect(await call()).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
    for (const call of all('test-only-token')) expect(await call()).toMatchObject({ status: 401, code: 'TOKEN_INVALID' });
    const ended = signIn('admin_bayu');
    revokeSession(ended.sessionId);
    for (const call of all(ended.token)) expect(await call()).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
    const old = signIn('admin_bayu');
    authClock.advance(2 * 60 * 60 * 1000);
    for (const call of all(old.token)) expect(await call()).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    expect(staffOpsWritesForTests()).toEqual([]);
  });

  it('a customer is 403 STAFF_ONLY on every operation, and nothing changes', async () => {
    for (const call of all(signIn('raka_demo').token)) expect(await call()).toMatchObject({ status: 403, code: 'STAFF_ONLY' });
    expect(staffOpsWritesForTests()).toEqual([]);
  });

  it('a staff session without the code step is 403 MFA_REQUIRED on every operation, even with ADMIN, and nothing changes', async () => {
    for (const call of all(signIn('admin_bayu', { mfaVerified: false }).token)) expect(await call()).toMatchObject({ status: 403, code: 'MFA_REQUIRED' });
    expect(staffOpsWritesForTests()).toEqual([]);
  });

  it('a staff member with no grant at all is 403 ROLE_REQUIRED, and a grant that is revoked stops working at the next request', async () => {
    const bayu = signIn('admin_bayu');
    expect((await change(bayu.token, 'AI', DISABLE)).status).toBe(200);
    setStaffGrantsForTests(bayu.userId, []);
    for (const call of all(bayu.token)) expect(await call()).toMatchObject({ status: 403, code: 'ROLE_REQUIRED' });
    expect(staffOpsWritesForTests()).toHaveLength(1);
  });

  it('an expired grant is not active (the clock of the mock)', async () => {
    const bayu = signIn('admin_bayu');
    setStaffGrantsForTests(bayu.userId, [{ code: 'ADMIN', expiresAt: new Date(authClock.now() + 60 * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z') }]);
    expect((await controls(bayu.token)).status).toBe(200);
    authClock.advance(61 * 1000);
    const again = issueAccessToken(createSession({ userId: bayu.userId, mfaVerified: true }).sessionId).token;
    expect((await controls(again)).status).toBe(403);
  });

  it('the gate is before the validation: a bad body from a user without the grant is 403, not 400', async () => {
    expect((await change(signIn('sinta_ops').token, 'AI', { nonsense: true })).status).toBe(403);
    expect((await replay(signIn('ops_keamanan_tio').token, 'abc', {})).status).toBe(403);
  });
});

describe('the validation, in the order of the backend', () => {
  const trading = () => signIn('ops_trading_aji').token;

  it('a bad body is 400 VALIDATION_FAILED with the field named; an unknown service is 400; and the validation is BEFORE the per-service role (AI_OPS on ORDER_SUBMISSION with a bad body is 400)', async () => {
    for (const body of [{}, { action: 'PAUSE', reason: DISABLE.reason }, { action: 'DISABLE', reason: 'pendek' }, { action: 'DISABLE', reason: DISABLE.reason, extra: 1 }, { action: 'DISABLE', reason: DISABLE.reason, expiresAt: 'besok' }, 'texto', null, { action: 'DISABLE', reason: '😀'.repeat(101) }]) {
      expect(await change(trading(), 'ORDER_SUBMISSION', body), JSON.stringify(body)).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    }
    expect(await change(trading(), 'NOPE', DISABLE)).toMatchObject({ status: 400 });
    expect(await change(signIn('ops_ai_maya').token, 'ORDER_SUBMISSION', { action: 'DISABLE', reason: 'x' })).toMatchObject({ status: 400 });
    expect(staffOpsWritesForTests()).toEqual([]);
  });

  it('expiresAt is only for DISABLE (ONLY_FOR_DISABLE) and must be in the future (NOT_IN_FUTURE), both 400', async () => {
    const future = new Date(authClock.now() + 3600 * 1000).toISOString();
    const only = await change(trading(), 'ORDER_SUBMISSION', { action: 'ENABLE', reason: 'Insiden selesai, aman', expiresAt: future });
    expect(only).toMatchObject({ status: 400 });
    expect(only.details.fieldErrors).toEqual([expect.objectContaining({ field: 'expiresAt', issue: 'ONLY_FOR_DISABLE' })]);
    const past = await change(trading(), 'ORDER_SUBMISSION', { ...DISABLE, expiresAt: new Date(authClock.now() - 1000).toISOString() });
    expect(past.details.fieldErrors).toEqual([expect.objectContaining({ field: 'expiresAt', issue: 'NOT_IN_FUTURE' })]);
    expect(staffOpsWritesForTests()).toEqual([]);
  });

  it('a DISABLE changes the switch (off, lastChange with the reason and the end time), and an ENABLE after it turns it on; setting the same state again is allowed', async () => {
    const token = trading();
    const end = new Date(authClock.now() + 3600 * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const off = await change(token, 'MARKET_DATA', { ...DISABLE, expiresAt: end });
    expect(off).toMatchObject({ status: 200, data: { environment: 'staging', serviceCode: 'MARKET_DATA', enabled: false, lastChange: { action: 'DISABLE', reason: DISABLE.reason, expiresAt: end } } });
    expect((await controls(token)).data.data[5]).toMatchObject({ enabled: false });
    expect((await change(token, 'MARKET_DATA', { action: 'ENABLE', reason: 'Umpan pulih, dicek ulang' })).data).toMatchObject({ enabled: true, lastChange: { action: 'ENABLE', expiresAt: null } });
    expect((await change(token, 'MARKET_DATA', { action: 'ENABLE', reason: 'Dicek ulang kedua kali' })).data).toMatchObject({ enabled: true, lastChange: { reason: 'Dicek ulang kedua kali' } });
  });

  it('a switch that has an end time comes back on by itself when the clock of the mock passes it', async () => {
    const token = signIn('admin_bayu').token;
    await change(token, 'UPLOADS', { ...DISABLE, expiresAt: new Date(authClock.now() + 60 * 1000).toISOString() });
    expect((await controls(token)).data.data[4].enabled).toBe(false);
    authClock.advance(61 * 1000);
    const fresh = signIn('admin_bayu').token;
    expect((await controls(fresh)).data.data[4]).toMatchObject({ enabled: true, lastChange: { action: 'DISABLE' } });
  });

  it('the reason is trimmed before it is kept', async () => {
    const { data } = await change(trading(), 'MARKET_DATA', { action: 'DISABLE', reason: '   Insiden 12: umpan basi   ' });
    expect(data.lastChange.reason).toBe('Insiden 12: umpan basi');
  });
});

describe('the dead outbox and the replay', () => {
  const admin = () => signIn('admin_bayu').token;

  it('lists the dead events newest first, 20 a page, with the page and the total, and no payload; asks for other pages and sizes', async () => {
    const first = await dead(admin());
    expect(first.data).toMatchObject({ page: 1, pageSize: 20, total: 23 });
    expect(first.data.data).toHaveLength(20);
    expect(first.data.data[0].outboxEventId).toBe(523);
    expect(JSON.stringify(first.data)).not.toMatch(/payload/i);
    expect(first.data.data.every((item) => item.status === 'DEAD')).toBe(true);
    expect((await dead(admin(), { page: 2 })).data.data.map((item) => item.outboxEventId)).toEqual([503, 502, 501]);
    expect((await dead(admin(), { page: 1, pageSize: 5 })).data.data).toHaveLength(5);
  });

  it('refuses a bad query with 400, after the gate', async () => {
    for (const query of [{ page: 0 }, { page: 'x' }, { pageSize: 101 }, { pageSize: 0 }, { foo: 1 }, { page: '1.5' }]) expect((await dead(admin(), query)).status, JSON.stringify(query)).toBe(400);
  });

  it('a replay puts the event back in the queue (RETRY, 0 attempts) and it leaves the dead list; the event keeps its id and identity', async () => {
    const before = (await dead(admin())).data.data.find((item) => item.outboxEventId === 520);
    const result = await replay(admin(), 520);
    expect(result).toMatchObject({ status: 200, data: { outboxEventId: 520, status: 'RETRY', attemptCount: 0, dedupeKey: before.dedupeKey, eventType: before.eventType } });
    const after = (await dead(admin())).data;
    expect(after.total).toBe(22);
    expect(after.data.some((item) => item.outboxEventId === 520)).toBe(false);
  });

  it('404 OUTBOX_EVENT_NOT_FOUND, 409 OUTBOX_EVENT_NOT_DEAD with the status now, and 409 after a replay (a second replay of the same event)', async () => {
    expect(await replay(admin(), 99999)).toMatchObject({ status: 404, code: 'OUTBOX_EVENT_NOT_FOUND' });
    const retrying = await replay(admin(), 600);
    expect(retrying).toMatchObject({ status: 409, code: 'OUTBOX_EVENT_NOT_DEAD' });
    expect(retrying.details.values).toEqual({ status: 'RETRY' });
    expect((await replay(admin(), 510)).status).toBe(200);
    expect((await replay(admin(), 510)).status).toBe(409);
    setOutboxEventStatusForTests(511, 'PUBLISHED');
    expect((await replay(admin(), 511)).details.values).toEqual({ status: 'PUBLISHED' });
    expect(staffOpsWritesForTests()).toEqual([{ operation: 'replayOutboxEvent', target: 510 }]);
  });

  it('refuses a bad id or reason with 400 (after the gate, before the lookup)', async () => {
    for (const id of ['0', 'abc', '-1', '1.5', '01']) expect((await replay(admin(), id)).status, id).toBe(400);
    for (const body of [{}, { reason: 'pendek' }, { reason: 'SMTP pulih, efeknya belum terjadi', force: true }, 'x', null]) expect((await replay(admin(), 501, body)).status, JSON.stringify(body)).toBe(400);
    expect(staffOpsWritesForTests()).toEqual([]);
  });
});

describe('a write that WAS committed but whose answer is lost, fails or is unreadable', () => {
  it.each([
    ['lost', 'network'],
    ['error500', 500],
    ['garbage', 200],
  ])('fault %s: the switch changed once, the caller sees %s', async (fault, expected) => {
    const token = signIn('ops_trading_aji').token;
    setStaffOpsFaultForTests(fault);
    const answer = await change(token, 'ORDER_SUBMISSION', DISABLE);
    expect(answer.status).toBe(expected);
    expect(staffOpsWritesForTests()).toEqual([{ operation: 'changeServiceControl', target: 'ORDER_SUBMISSION', action: 'DISABLE' }]);
    expect((await controls(token)).data.data[0].enabled).toBe(false); // the fault is one-shot, the state is the committed one
    expect((await change(token, 'ORDER_SUBMISSION', { action: 'ENABLE', reason: 'Insiden selesai, aman' })).status).toBe(200);
  });

  it('the same for a replay, and the event is back in the queue even though the caller never heard it', async () => {
    const token = signIn('admin_bayu').token;
    setStaffOpsFaultForTests('lost');
    expect((await replay(token, 505)).status).toBe('network');
    expect((await dead(token)).data.total).toBe(22);
    expect((await replay(token, 505)).status).toBe(409);
  });

  it('rejects an unknown fault name, and the state is reset for the next test', () => {
    expect(() => setStaffOpsFaultForTests('boom')).toThrow(RangeError);
    setServiceControlForTests('AI', { action: 'DISABLE', effectiveAt: '2026-12-13T00:00:00Z', reason: 'x' });
  });

  it('starts clean in every test (nothing of the previous test is left)', async () => {
    expect((await controls(signIn('admin_bayu').token)).data.data[2]).toMatchObject({ serviceCode: 'AI', enabled: true });
    expect((await dead(signIn('admin_bayu').token)).data.total).toBe(23);
    expect(staffOpsWritesForTests()).toEqual([]);
  });
});
