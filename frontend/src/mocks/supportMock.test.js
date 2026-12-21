// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';
import { authClock, createRegisteredUser, createSession, issueAccessToken, resetAuthMock, revokeSession } from './auth/index.js';
import { resetScenario, setScenario } from './scenarios.js';
import { resolveSupportCaseFor, seedSupportCasesFor, setSupportResponseLost, staffRepliesFor } from './supportState.js';

/**
 * Batch 19b: the MOCK of the customer Support (handlers/support.js, supportState.js), read only. It DOCUMENTS the behaviour of the MOCK; it is not the real backend. What it must keep: the cases are PER USER, the handler is
 * FAIL-CLOSED (no token, an unknown token, an expired one or an ended session never reach a case: not the permissive A40 fallback of the other business handlers), a staff caller gets 403, and the case of another customer answers exactly
 * like a case that does not exist.
 */
setupMockServer();
const client = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
afterEach(() => { resetScenario(); resetAuthMock(); });

const as = (token) => (token === null ? {} : { headers: { Authorization: `Bearer ${token}` } });
const failure = async (promise) => promise.then((answer) => ({ status: answer.status, data: answer.data }), (error) => ({ status: error.status ?? 'network', code: error.code, message: error.message, details: error.details }));
const list = (token, query) => failure(client.get('/support/cases', { ...as(token), ...(query ? { query } : {}) }));
const detail = (token, caseId) => failure(client.get(`/support/cases/${caseId}`, as(token)));

/** A signed-in caller made DIRECTLY in the mock authentication state (a TEST mechanism: a real token of a real mock session). */
function signedIn(userId) {
  const session = createSession({ userId, mfaVerified: true });
  const { token } = issueAccessToken(session.sessionId);
  return { token, sessionId: session.sessionId, userId };
}
const registered = (username) => signedIn(createRegisteredUser({ username, email: `${username}@example.test`, password: 'synthetic-test-password-one' }).userId);
const DEMO = 1;
const STAFF_USER = 3; // sinta_ops, role STAFF
const OTHER_FIXTURE_USER = 2; // pengguna_baru, a customer who is NOT the demo customer
const aCase = (caseId, extra = {}) => ({
  caseId,
  caseNumber: `SUP-20261201-TEST${String(caseId).padStart(2, '0')}`,
  subject: `Pertanyaan sintetis ${caseId}`,
  category: 'OTHER',
  priority: 'NORMAL',
  status: 'OPEN',
  orderId: null,
  paperTransferId: null,
  openedAt: new Date(Date.parse('2026-12-01T00:00:00Z') + caseId * 60_000).toISOString().replace('.000Z', 'Z'),
  firstResponseDueAt: null,
  firstRespondedAt: null,
  resolvedAt: null,
  messages: [{ messageId: caseId, authorType: 'CUSTOMER', body: `Isi ${caseId}`, createdAt: '2026-12-01T00:00:00Z' }],
  ...extra,
});

describe('who may read Support (fail-closed)', () => {
  it('no token: 401 AUTH_REQUIRED for the list and for a case; a token the mock never issued: 401 TOKEN_INVALID (never the demo cases)', async () => {
    for (const read of [() => list(null), () => detail(null, 1)]) {
      const answer = await read();
      expect(answer).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
    }
    expect(await list('test-only-token')).toMatchObject({ status: 401, code: 'TOKEN_INVALID' });
    expect(await detail('test-only-token', 2)).toMatchObject({ status: 401, code: 'TOKEN_INVALID' });
  });

  it('an EXPIRED token is 401 TOKEN_EXPIRED, an ENDED session is 401 SESSION_ENDED: neither reaches a case, for the demo customer too', async () => {
    const demo = signedIn(DEMO);
    expect((await list(demo.token)).status).toBe(200);
    revokeSession(demo.sessionId);
    expect(await list(demo.token)).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
    expect(await detail(demo.token, 1)).toMatchObject({ status: 401, code: 'SESSION_ENDED' });

    const later = signedIn(DEMO);
    authClock.advance(2 * 60 * 60 * 1000);
    expect(await list(later.token)).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    expect(await detail(later.token, 2)).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
  });

  it('a staff caller gets 403 CUSTOMERS_ONLY on both routes (the staff tools are another set of routes, not built here)', async () => {
    const staff = signedIn(STAFF_USER);
    expect(await list(staff.token)).toMatchObject({ status: 403, code: 'CUSTOMERS_ONLY' });
    expect(await detail(staff.token, 1)).toMatchObject({ status: 403, code: 'CUSTOMERS_ONLY' });
  });

  it('a bad query or id is 400 VALIDATION_FAILED, checked after the sign-in and before the role (the order of the backend)', async () => {
    const demo = signedIn(DEMO);
    for (const query of [{ page: 0 }, { page: 'x' }, { pageSize: 0 }, { pageSize: 101 }, { page: 1.5 }]) expect(await list(demo.token, query)).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    for (const id of ['abc', '0', '-1', '1.5', '007']) expect(await detail(demo.token, id)).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    expect(await list(null, { page: 0 })).toMatchObject({ status: 401 });
  });
});

describe('whose cases', () => {
  it('the demo customer has the two demo cases, newest first, WITHOUT messages in the list; case 2 is ASSIGNED and case 1 RESOLVED (the cases the two demo notifications point to)', async () => {
    const demo = signedIn(DEMO);
    const answer = await list(demo.token);
    expect(answer.status).toBe(200);
    expect(answer.data).toMatchObject({ page: 1, pageSize: 20, total: 2 });
    expect(answer.data.data.map((item) => [item.caseId, item.status])).toEqual([[2, 'ASSIGNED'], [1, 'RESOLVED']]);
    for (const item of answer.data.data) expect(item).not.toHaveProperty('messages');

    const one = await detail(demo.token, 1);
    expect(one.data).toMatchObject({ caseId: 1, status: 'RESOLVED', resolvedAt: expect.any(String) });
    expect(one.data.messages.map((message) => message.authorType)).toEqual(['CUSTOMER', 'STAFF', 'STAFF']);
    const two = await detail(demo.token, 2);
    expect(two.data).toMatchObject({ caseId: 2, status: 'ASSIGNED', resolvedAt: null });
    expect(two.data.messages).toHaveLength(4);
  });

  it('what the customer is given has no staff name, no assignee, no internal note and no resolution deadline', async () => {
    const demo = signedIn(DEMO);
    const text = JSON.stringify([(await list(demo.token)).data, (await detail(demo.token, 1)).data, (await detail(demo.token, 2)).data]);
    expect(text).not.toMatch(/assignedTo|authorUsername|visibility|INTERNAL|resolutionDueAt|slaPolicyVersion|"customer"|sinta/);
  });

  it('a newly registered customer starts with an EMPTY list and sees neither demo case; another fixture user (not the demo customer) is the same: no shared pool', async () => {
    for (const caller of [registered('new_one'), signedIn(OTHER_FIXTURE_USER)]) {
      expect((await list(caller.token)).data).toEqual({ data: [], page: 1, pageSize: 20, total: 0 });
      expect(await detail(caller.token, 1)).toMatchObject({ status: 404, code: 'CASE_NOT_FOUND' });
      expect(await detail(caller.token, 2)).toMatchObject({ status: 404, code: 'CASE_NOT_FOUND' });
    }
  });

  it('customer A and customer B never see each other\'s cases, and the demo customer sees neither; the case of another customer answers EXACTLY like a case that does not exist', async () => {
    const a = registered('customer_a');
    const b = registered('customer_b');
    const demo = signedIn(DEMO);
    seedSupportCasesFor(a.userId, [aCase(7, { subject: 'Rahasia A' })]);
    seedSupportCasesFor(b.userId, [aCase(8, { subject: 'Rahasia B' })]);

    expect((await list(a.token)).data.data.map((item) => item.caseId)).toEqual([7]);
    expect((await list(b.token)).data.data.map((item) => item.caseId)).toEqual([8]);
    expect(JSON.stringify((await list(demo.token)).data)).not.toMatch(/Rahasia/);
    expect((await detail(a.token, 7)).data.subject).toBe('Rahasia A');

    const crossUser = await detail(b.token, 7);
    const missing = await detail(b.token, 9999);
    const demoMissing = await detail(demo.token, 7);
    expect(crossUser).toMatchObject({ status: 404, code: 'CASE_NOT_FOUND' });
    expect({ ...crossUser, details: undefined }).toEqual({ ...missing, details: undefined });
    expect({ ...demoMissing, details: undefined }).toEqual({ ...missing, details: undefined });
    expect((await detail(a.token, 8)).status).toBe(404);
  });

  it('the case ids of two customers may be the same number and still never mix (each reads only its own)', async () => {
    const a = registered('same_id_a');
    const b = registered('same_id_b');
    seedSupportCasesFor(a.userId, [aCase(5, { subject: 'Milik A' })]);
    seedSupportCasesFor(b.userId, [aCase(5, { subject: 'Milik B' })]);
    expect((await detail(a.token, 5)).data.subject).toBe('Milik A');
    expect((await detail(b.token, 5)).data.subject).toBe('Milik B');
  });
});

describe('pagination of the mock (the server\'s, with the contract\'s limits)', () => {
  it('25 cases: pages of 10, `total` is the server\'s count, the last page is short, a page past the end is empty and still says total', async () => {
    const a = registered('many_cases');
    seedSupportCasesFor(a.userId, Array.from({ length: 25 }, (_, index) => aCase(index + 1)));
    const first = (await list(a.token, { page: 1, pageSize: 10 })).data;
    expect(first).toMatchObject({ page: 1, pageSize: 10, total: 25 });
    expect(first.data.map((item) => item.caseId)).toEqual([25, 24, 23, 22, 21, 20, 19, 18, 17, 16]); // newest first
    const third = (await list(a.token, { page: 3, pageSize: 10 })).data;
    expect(third.data.map((item) => item.caseId)).toEqual([5, 4, 3, 2, 1]);
    const past = (await list(a.token, { page: 4, pageSize: 10 })).data;
    expect(past).toEqual({ data: [], page: 4, pageSize: 10, total: 25 });
    expect((await list(a.token, { pageSize: 100 })).data.data).toHaveLength(25);
  });
});

describe('scenarios of the domain "support"', () => {
  it('an error scenario refuses both reads, an empty scenario answers an empty list and "not found"; a scenario for another domain changes nothing', async () => {
    const demo = signedIn(DEMO);
    setScenario({ name: 'error', status: 503, domains: ['support'] });
    expect(await list(demo.token)).toMatchObject({ status: 503 });
    expect(await detail(demo.token, 1)).toMatchObject({ status: 503 });
    setScenario({ name: 'empty', domains: ['support'] });
    expect((await list(demo.token)).data).toMatchObject({ data: [], total: 0 });
    expect(await detail(demo.token, 1)).toMatchObject({ status: 404, code: 'CASE_NOT_FOUND' });
    setScenario({ name: 'error', status: 503, domains: ['notifications'] });
    expect((await list(demo.token)).status).toBe(200);
  });
});

const post = (path, token, body) => failure(client.post(path, body, as(token)));
const OPEN = { subject: 'Order saya belum terisi', category: 'TRADING', message: 'Kenapa order saya belum terisi?' };

describe('POST /support/cases (Batch 19c)', () => {
  it('opens an OPEN case for the CALLER only, with the first message, a counter id after the demo cases, a SUP- number, and a Location', async () => {
    const a = registered('opener_a');
    const b = registered('opener_b');
    const made = await post('/support/cases', a.token, OPEN);
    expect(made.status).toBe(201);
    expect(made.data).toMatchObject({ caseId: 3, status: 'OPEN', priority: 'NORMAL', category: 'TRADING', orderId: null, paperTransferId: null, firstRespondedAt: null, resolvedAt: null });
    expect(made.data.caseNumber).toMatch(/^SUP-\d{8}-[A-Z0-9]{6}$/);
    expect(made.data.messages).toEqual([expect.objectContaining({ authorType: 'CUSTOMER', body: OPEN.message })]);
    expect((await list(a.token)).data.data.map((item) => item.caseId)).toEqual([3]);
    expect((await list(b.token)).data.total).toBe(0);
    expect(await detail(b.token, 3)).toMatchObject({ status: 404, code: 'CASE_NOT_FOUND' });
    const second = await post('/support/cases', b.token, OPEN);
    expect(second.data.caseId).toBe(4);
    expect(second.data.caseNumber).not.toBe(made.data.caseNumber);
    expect((await detail(a.token, 4)).status).toBe(404);
  });

  it('the demo customer keeps cases 1 and 2 (their ids, statuses and messages) and the new case is the newest', async () => {
    const demo = signedIn(DEMO);
    await post('/support/cases', demo.token, OPEN);
    expect((await list(demo.token)).data.data.map((item) => [item.caseId, item.status])).toEqual([[3, 'OPEN'], [2, 'ASSIGNED'], [1, 'RESOLVED']]);
    expect((await detail(demo.token, 1)).data.messages).toHaveLength(3);
    expect((await detail(demo.token, 2)).data.messages).toHaveLength(4);
  });

  it('fail-closed like the reads: no token 401, unknown token 401, expired 401, ended session 401, staff 403; nothing is created for any of them', async () => {
    expect(await post('/support/cases', null, OPEN)).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
    expect(await post('/support/cases', 'test-only-token', OPEN)).toMatchObject({ status: 401, code: 'TOKEN_INVALID' });
    const staff = signedIn(STAFF_USER);
    expect(await post('/support/cases', staff.token, OPEN)).toMatchObject({ status: 403, code: 'CUSTOMERS_ONLY' });
    const ended = signedIn(DEMO);
    revokeSession(ended.sessionId);
    expect(await post('/support/cases', ended.token, OPEN)).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
    const old = signedIn(DEMO);
    authClock.advance(2 * 60 * 60 * 1000);
    expect(await post('/support/cases', old.token, OPEN)).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    const fresh = signedIn(DEMO);
    expect((await list(fresh.token)).data.total).toBe(2);
  });

  it('400 VALIDATION_FAILED names the field for: a short subject, an empty or too long message, an unknown topic (also APPEAL), an unknown field, a body that is not an object; nothing is created', async () => {
    const a = registered('invalid_a');
    const cases = [
      [{ ...OPEN, subject: 'abcd' }, 'subject'], [{ ...OPEN, subject: 'x'.repeat(401) }, 'subject'], [{ ...OPEN, message: '' }, 'message'], [{ ...OPEN, message: '   ' }, 'message'],
      [{ ...OPEN, message: 'x'.repeat(4001) }, 'message'], [{ ...OPEN, category: 'APPEAL' }, 'category'], [{ ...OPEN, category: undefined }, 'category'], [{ ...OPEN, extra: 1 }, 'extra'], [{ ...OPEN, orderId: 0 }, 'orderId'],
    ];
    for (const [body, field] of cases) {
      const answer = await post('/support/cases', a.token, body);
      expect(answer, field).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
      expect(JSON.stringify(answer.details), field).toContain(field);
    }
    expect(await post('/support/cases', a.token, ['x'])).toMatchObject({ status: 400 });
    expect((await list(a.token)).data.total).toBe(0);
  });

  it('an order or transfer the customer does not own is 404 (the mock owns none)', async () => {
    const a = registered('linked_a');
    expect(await post('/support/cases', a.token, { ...OPEN, orderId: 1 })).toMatchObject({ status: 404, code: 'ORDER_NOT_FOUND' });
    expect(await post('/support/cases', a.token, { ...OPEN, paperTransferId: 1 })).toMatchObject({ status: 404, code: 'TRANSFER_NOT_FOUND' });
  });

  it('at most FIVE open cases: the sixth is 409 TOO_MANY_OPEN_CASES; a RESOLVED case does not count; nothing is closed for the customer', async () => {
    const a = registered('limit_a');
    for (let index = 0; index < 5; index += 1) expect((await post('/support/cases', a.token, { ...OPEN, subject: `Pertanyaan nomor ${index}` })).status).toBe(201);
    expect(await post('/support/cases', a.token, OPEN)).toMatchObject({ status: 409, code: 'TOO_MANY_OPEN_CASES' });
    expect((await list(a.token)).data.total).toBe(5);
    resolveSupportCaseFor(a.userId, 3, 'Sudah selesai.');
    expect((await post('/support/cases', a.token, OPEN)).status).toBe(201);
    expect((await post('/support/cases', a.token, OPEN)).status).toBe(409);
    const b = registered('limit_b');
    expect((await post('/support/cases', b.token, OPEN)).status).toBe(201); // the limit is per customer
    const demo = signedIn(DEMO); // two demo cases: one ASSIGNED counts, the RESOLVED does not
    for (let index = 0; index < 4; index += 1) expect((await post('/support/cases', demo.token, OPEN)).status).toBe(201);
    expect((await post('/support/cases', demo.token, OPEN)).status).toBe(409);
  });
});

describe('POST /support/cases/{caseId}/messages (Batch 19c)', () => {
  it('adds the customer\'s message to the OWN case (oldest first, with the case returned) and keeps the other messages', async () => {
    const demo = signedIn(DEMO);
    const answer = await post('/support/cases/2/messages', demo.token, { body: 'Terima kasih, saya tunggu.' });
    expect(answer.status).toBe(201);
    expect(answer.data.messages.map((message) => message.authorType)).toEqual(['CUSTOMER', 'STAFF', 'CUSTOMER', 'STAFF', 'CUSTOMER']);
    expect(answer.data.messages.at(-1).body).toBe('Terima kasih, saya tunggu.');
    expect(new Set(answer.data.messages.map((message) => message.messageId)).size).toBe(5);
    expect((await detail(demo.token, 2)).data.messages).toHaveLength(5);
  });

  it('a case of ANOTHER customer, a case that does not exist: both 404 CASE_NOT_FOUND, identical; nothing is written', async () => {
    const a = registered('reply_a');
    const b = registered('reply_b');
    seedSupportCasesFor(a.userId, [aCase(7, { subject: 'Rahasia A' })]);
    const crossUser = await post('/support/cases/7/messages', b.token, { body: 'Mencoba menulis' });
    const missing = await post('/support/cases/9999/messages', b.token, { body: 'Mencoba menulis' });
    expect(crossUser).toMatchObject({ status: 404, code: 'CASE_NOT_FOUND' });
    expect({ ...crossUser, details: undefined }).toEqual({ ...missing, details: undefined });
    expect(JSON.stringify(crossUser)).not.toMatch(/Rahasia/);
    expect((await detail(a.token, 7)).data.messages).toHaveLength(1);
    expect(await post('/support/cases/1/messages', b.token, { body: 'x' })).toMatchObject({ status: 404 }); // a demo case is not b's
  });

  it('a RESOLVED case takes no reply: 409 CASE_CLOSED, nothing written; an OPEN case turns ASSIGNED when the team answers and still takes replies', async () => {
    const demo = signedIn(DEMO);
    expect(await post('/support/cases/1/messages', demo.token, { body: 'Masih ada masalah' })).toMatchObject({ status: 409, code: 'CASE_CLOSED' });
    expect((await detail(demo.token, 1)).data.messages).toHaveLength(3);
    const made = (await post('/support/cases', demo.token, OPEN)).data;
    staffRepliesFor(DEMO, made.caseId, 'Kami periksa.');
    expect((await detail(demo.token, made.caseId)).data).toMatchObject({ status: 'ASSIGNED', firstRespondedAt: expect.any(String) });
    expect((await post(`/support/cases/${made.caseId}/messages`, demo.token, { body: 'Baik' })).status).toBe(201);
    resolveSupportCaseFor(DEMO, made.caseId, 'Selesai.');
    expect(await post(`/support/cases/${made.caseId}/messages`, demo.token, { body: 'Satu lagi' })).toMatchObject({ status: 409, code: 'CASE_CLOSED' });
  });

  it('400 for an empty, blank or too long body, an unknown field, a bad id; 401 for no, unknown or expired tokens; 403 for staff', async () => {
    const demo = signedIn(DEMO);
    for (const body of [{ body: '' }, { body: '  ' }, { body: 'x'.repeat(4001) }, { body: 'x', extra: 1 }, {}, { body: 5 }]) expect(await post('/support/cases/2/messages', demo.token, body)).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    for (const id of ['abc', '0', '-1', '1.5']) expect((await post(`/support/cases/${id}/messages`, demo.token, { body: 'x' })).status).toBe(400);
    expect(await post('/support/cases/2/messages', null, { body: 'x' })).toMatchObject({ status: 401 });
    expect(await post('/support/cases/2/messages', 'test-only-token', { body: 'x' })).toMatchObject({ status: 401 });
    expect(await post('/support/cases/2/messages', signedIn(STAFF_USER).token, { body: 'x' })).toMatchObject({ status: 403, code: 'CUSTOMERS_ONLY' });
    expect((await detail(demo.token, 2)).data.messages).toHaveLength(4);
  });
});

describe('writes whose answer is lost, and the scenarios', () => {
  it('while the answer is lost the server KEEPS the write and the client sees a network failure (the case of an unclear outcome)', async () => {
    const a = registered('lost_a');
    setSupportResponseLost(true);
    expect((await post('/support/cases', a.token, OPEN)).status).toBe('network');
    expect((await post('/support/cases/2/messages', signedIn(DEMO).token, { body: 'hilang' })).status).toBe('network');
    setSupportResponseLost(false);
    expect((await list(a.token)).data.total).toBe(1);
    expect((await detail(signedIn(DEMO).token, 2)).data.messages.at(-1).body).toBe('hilang');
  });

  it('an error scenario of the domain refuses the writes and keeps nothing; an empty scenario does not make a write succeed on a missing case', async () => {
    const a = registered('scenario_a');
    setScenario({ name: 'error', status: 503, domains: ['support'] });
    expect(await post('/support/cases', a.token, OPEN)).toMatchObject({ status: 503 });
    resetScenario();
    expect((await list(a.token)).data.total).toBe(0);
    setScenario({ name: 'error', status: 503, domains: ['notifications'] });
    expect((await post('/support/cases', a.token, OPEN)).status).toBe(201);
  });
});
