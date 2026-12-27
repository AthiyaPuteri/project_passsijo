// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';
import { authClock, createRegisteredUser, createSession, findMockUserByUsername, issueAccessToken, resetAuthMock, revokeSession, setStaffGrantsForTests, STAFF_FIXTURES } from './auth/index.js';
import { STAFF_OPS_STATUS_GRANTS } from './handlers/staff.js';

/**
 * Batch 21b: the staff fixtures and the GATE of every staff route of the MOCK (handlers/staffGate.js), through a real HTTP client. It documents the behaviour of the MOCK, which follows backend/src/middleware/authenticate.js and
 * requireStaffRole.js (read only): sign-in, then STAFF_ONLY, then MFA_REQUIRED, then ROLE_REQUIRED. There is no fallback to a demo user, no sentinel token and no bypass of the code step.
 */
setupMockServer();
const client = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
afterEach(() => resetAuthMock());

const as = (token) => (token === null ? {} : { headers: { Authorization: `Bearer ${token}` } });
const outcome = async (promise) => promise.then((answer) => ({ status: answer.status, data: answer.data }), (error) => ({ status: error.status ?? 'network', code: error.code }));
const status = (token) => outcome(client.get('/staff/ops/status', as(token)));
const me = (token) => outcome(client.get('/me', as(token)));
const signIn = (username, { mfaVerified = true } = {}) => {
  const user = findMockUserByUsername(username);
  const session = createSession({ userId: user.userId, mfaVerified });
  return { token: issueAccessToken(session.sessionId).token, sessionId: session.sessionId, userId: user.userId };
};

describe('the staff fixtures', () => {
  it('are the grants of the plan, each id and user name once, apart from the older list, and registering does not move the ids of customers', () => {
    expect(STAFF_FIXTURES.map((user) => [user.username, user.staffRoles.map((role) => role.code)])).toEqual([
      ['moderator_dina', ['MODERATOR']], ['penerbit_hadi', ['RESEARCH_PUBLISHER']], ['penerbit_rina', ['RESEARCH_PUBLISHER']], ['ops_trading_aji', ['TRADING_OPS']], ['ops_ai_maya', ['AI_OPS']],
      ['ops_keamanan_tio', ['SECURITY_OPS']], ['admin_bayu', ['ADMIN']], ['staf_multi_sari', ['SUPPORT', 'MODERATOR']], ['staf_lain', ['FUTURE_ROLE']],
      ['staf_semua_peran', ['SUPPORT', 'MODERATOR', 'RESEARCH_PUBLISHER', 'TRADING_OPS', 'AI_OPS', 'SECURITY_OPS', 'COMPLIANCE', 'ADMIN']],
      ['kepatuhan_wira', ['COMPLIANCE']],
    ]);
    expect(new Set(STAFF_FIXTURES.map((user) => user.userId)).size).toBe(STAFF_FIXTURES.length);
    expect(STAFF_FIXTURES.every((user) => user.role === 'STAFF' && user.userId >= 901 && user.email.endsWith('@example.test') && user.staffRoles.every((role) => role.expiresAt === null))).toBe(true);
    expect(findMockUserByUsername('sinta_ops')).toMatchObject({ userId: 3, staffRoles: [{ code: 'SUPPORT' }] });
    expect(createRegisteredUser({ username: 'pelanggan_baru_a', email: 'a@example.test', password: 'synthetic-test-password-one' }).userId).toBe(9);
  });

  it('GET /me answers the grants of the user NOW (a changed grant is seen at the next call), and never the grants of a customer', async () => {
    const dina = signIn('moderator_dina');
    expect(await me(dina.token)).toMatchObject({ status: 200, data: { role: 'STAFF', staffRoles: [{ code: 'MODERATOR', expiresAt: null }] } });
    setStaffGrantsForTests(dina.userId, [{ code: 'SUPPORT', expiresAt: null }]);
    expect((await me(dina.token)).data.staffRoles).toEqual([{ code: 'SUPPORT', expiresAt: null }]);
    const customer = signIn('raka_demo');
    expect((await me(customer.token)).data.staffRoles).toEqual([]);
  });
});

describe('the gate, in the order of the backend', () => {
  it('no token 401 AUTH_REQUIRED; a token the mock never issued (the sentinel included) 401 TOKEN_INVALID; an ended session 401 SESSION_ENDED; an expired token 401 TOKEN_EXPIRED', async () => {
    expect(await status(null)).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
    for (const token of ['test-only-token', 'mock-access.999.999', 'x']) expect(await status(token), token).toMatchObject({ status: 401, code: 'TOKEN_INVALID' });
    const ended = signIn('admin_bayu');
    revokeSession(ended.sessionId);
    expect(await status(ended.token)).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
    const old = signIn('admin_bayu');
    authClock.advance(2 * 60 * 60 * 1000);
    expect(await status(old.token)).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
  });

  it('a customer (the demo customer, a new one) is 403 STAFF_ONLY, with a good token and a verified session', async () => {
    expect(await status(signIn('raka_demo').token)).toMatchObject({ status: 403, code: 'STAFF_ONLY' });
    const made = createRegisteredUser({ username: 'pelanggan_b', email: 'b@example.test', password: 'synthetic-test-password-one' });
    const session = createSession({ userId: made.userId, mfaVerified: true });
    expect(await status(issueAccessToken(session.sessionId).token)).toMatchObject({ status: 403, code: 'STAFF_ONLY' });
  });

  it('a staff session that did not finish the code step is 403 MFA_REQUIRED, even with the right grant (and before the grant is looked at)', async () => {
    expect(await status(signIn('admin_bayu', { mfaVerified: false }).token)).toMatchObject({ status: 403, code: 'MFA_REQUIRED' });
    expect(await status(signIn('moderator_dina', { mfaVerified: false }).token)).toMatchObject({ status: 403, code: 'MFA_REQUIRED' });
  });

  it('a staff member with no grant the route accepts is 403 ROLE_REQUIRED: SUPPORT, MODERATOR, RESEARCH_PUBLISHER, AI_OPS, an unknown grant, an expired grant, a user whose role has ended', async () => {
    for (const username of ['sinta_ops', 'moderator_dina', 'penerbit_hadi', 'penerbit_rina', 'ops_ai_maya', 'staf_lain', 'staf_multi_sari', 'staf_kedaluwarsa']) {
      expect(await status(signIn(username).token), username).toMatchObject({ status: 403, code: 'ROLE_REQUIRED' });
    }
    const aji = signIn('ops_trading_aji');
    setStaffGrantsForTests(aji.userId, [{ code: 'TRADING_OPS', expiresAt: '2020-01-01T00:00:00Z' }]);
    expect(await status(aji.token)).toMatchObject({ status: 403, code: 'ROLE_REQUIRED' });
  });

  it(`the grants ${STAFF_OPS_STATUS_GRANTS.join(', ')} read the status (and ADMIN alone, or all grants together, do too); the answer has no customer data`, async () => {
    for (const username of ['ops_trading_aji', 'ops_keamanan_tio', 'admin_bayu', 'staf_semua_peran']) {
      const answer = await status(signIn(username).token);
      expect(answer, username).toMatchObject({ status: 200, data: { attention: expect.any(Array), asOf: expect.any(String) } });
    }
    expect(JSON.stringify((await status(signIn('admin_bayu').token)).data)).not.toMatch(/raka|@example/);
  });

  it('a revoked grant stops working at once (the grants are read on every request, like the backend), and a granted one starts at once', async () => {
    const session = signIn('ops_trading_aji');
    expect((await status(session.token)).status).toBe(200);
    setStaffGrantsForTests(session.userId, []);
    expect(await status(session.token)).toMatchObject({ status: 403, code: 'ROLE_REQUIRED' });
    setStaffGrantsForTests(session.userId, [{ code: 'SECURITY_OPS', expiresAt: null }]);
    expect((await status(session.token)).status).toBe(200);
  });

  it('is read only: there is no handler for another method on the route', async () => {
    const admin = signIn('admin_bayu');
    for (const method of ['post', 'put', 'delete']) expect((await outcome(client[method]('/staff/ops/status', ...(method === 'delete' ? [as(admin.token)] : [{}, as(admin.token)])))).status, method).not.toBe(200);
  });
});
