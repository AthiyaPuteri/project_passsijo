// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';
import { authClock, createRegisteredUser, createSession, issueAccessToken, resetAuthMock, revokeSession } from './auth/index.js';
import { resetScenario } from './scenarios.js';
import { seedSupportCasesFor } from './supportState.js';

/**
 * Batch 19d: the OWNERSHIP MATRIX of the mock Support: who may read, open and reply, for every kind of caller. It documents the behaviour of the MOCK (not the real backend, which enforces ownership in its own SQL; a mock can hide a
 * missing check there). What it must keep, and what is checked for EVERY caller on EVERY operation:
 *   - a customer reads and writes only their OWN cases; the case of another customer and a case that does not exist answer the SAME 404 CASE_NOT_FOUND;
 *   - no answer to somebody who is not the owner ever holds the owner's text (not the subject, not a message, not the case number);
 *   - no caller falls back to the demo cases: no token, an unknown token, an expired token or an ended session is 401 and nothing is read or written, and a legacy fixture user (a customer who is not the demo customer) has no cases;
 *   - staff get 403 CUSTOMERS_ONLY on every route;
 *   - a case a caller opens is theirs, whatever else the request says.
 * A40 (the legacy fallback to demo data of the OTHER business handlers) is not touched and stays OPEN; Support does not use it.
 */
setupMockServer();
const client = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
afterEach(() => { resetScenario(); resetAuthMock(); });

const SECRET = 'RAHASIA-PEMILIK-A-98765';
const as = (token) => (token === null ? {} : { headers: { Authorization: `Bearer ${token}` } });
const outcome = (promise) => promise.then((answer) => ({ status: answer.status, data: answer.data }), (error) => ({ status: error.status ?? 'network', code: error.code, message: error.message, details: error.details }));
const call = {
  list: (token) => outcome(client.get('/support/cases', as(token))),
  detail: (token, id) => outcome(client.get(`/support/cases/${id}`, as(token))),
  open: (token, body) => outcome(client.post('/support/cases', body, as(token))),
  reply: (token, id, body) => outcome(client.post(`/support/cases/${id}/messages`, { body }, as(token))),
};
const OPEN = { subject: 'Pertanyaan dari penelepon', category: 'OTHER', message: 'Isi pertanyaan dari penelepon' };

const signedIn = (userId) => {
  const session = createSession({ userId, mfaVerified: true });
  return { token: issueAccessToken(session.sessionId).token, sessionId: session.sessionId, userId };
};
const registered = (username) => signedIn(createRegisteredUser({ username, email: `${username}@example.test`, password: 'synthetic-test-password-one' }).userId);
const aCase = (caseId, extra = {}) => ({
  caseId,
  caseNumber: `SUP-20261201-OWN${String(caseId).padStart(3, '0')}`,
  subject: `Subjek ${SECRET}`,
  category: 'OTHER',
  priority: 'NORMAL',
  status: 'OPEN',
  orderId: null,
  paperTransferId: null,
  openedAt: '2026-12-01T00:00:00Z',
  firstResponseDueAt: null,
  firstRespondedAt: null,
  resolvedAt: null,
  messages: [{ messageId: caseId, authorType: 'CUSTOMER', body: `Pesan ${SECRET}`, createdAt: '2026-12-01T00:00:00Z' }],
  ...extra,
});
const DEMO = 1;
const LEGACY_CUSTOMER = 2; // pengguna_baru: a fixture customer who is not the demo customer
const STAFF = 3; // sinta_ops
const leaks = (answer) => JSON.stringify(answer).includes(SECRET) || JSON.stringify(answer).includes('SUP-20261201-OWN');

describe('the Support ownership matrix', () => {
  it('every kind of caller, on every operation, against a case that belongs to customer A', async () => {
    const a = registered('owner_a');
    const b = registered('owner_b');
    seedSupportCasesFor(a.userId, [aCase(9)]);
    const ended = signedIn(DEMO);
    revokeSession(ended.sessionId);
    const endedAnswers = [await call.list(ended.token), await call.detail(ended.token, 2), await call.open(ended.token, OPEN), await call.reply(ended.token, 2, 'x')];
    for (const answer of endedAnswers) expect(answer).toMatchObject({ status: 401, code: 'SESSION_ENDED' });
    const expired = signedIn(DEMO);
    authClock.advance(2 * 60 * 60 * 1000);
    const fresh = {
      a: signedIn(a.userId), b: signedIn(b.userId), legacy: signedIn(LEGACY_CUSTOMER), demo: signedIn(DEMO), staff: signedIn(STAFF),
    };

    // the owner: reads and writes their own case
    expect((await call.detail(fresh.a.token, 9)).data.subject).toContain(SECRET);
    expect((await call.list(fresh.a.token)).data.data.map((item) => item.caseId)).toEqual([9]);
    expect((await call.reply(fresh.a.token, 9, 'Balasan pemilik')).status).toBe(201);

    // everybody else gets the SAME not-found for A's case as for a case that does not exist, and never A's text
    const missing = await call.detail(fresh.b.token, 424242);
    expect(missing).toMatchObject({ status: 404, code: 'CASE_NOT_FOUND' });
    for (const [name, caller] of Object.entries({ b: fresh.b, legacy: fresh.legacy, demo: fresh.demo })) {
      const detail = await call.detail(caller.token, 9);
      const reply = await call.reply(caller.token, 9, 'Mencoba menulis di kasus orang lain');
      expect(detail, `${name} detail`).toMatchObject({ status: 404, code: 'CASE_NOT_FOUND' });
      expect(reply, `${name} reply`).toMatchObject({ status: 404, code: 'CASE_NOT_FOUND' });
      expect({ ...detail, details: undefined }, `${name} detail equals missing`).toEqual({ ...missing, details: undefined });
      expect(leaks(detail) || leaks(reply), `${name} leak`).toBe(false);
      expect(leaks(await call.list(caller.token)), `${name} list leak`).toBe(false);
    }
    // what they tried to write did not land in A's case
    const after = (await call.detail(fresh.a.token, 9)).data;
    expect(after.messages.map((message) => message.body)).toEqual([`Pesan ${SECRET}`, 'Balasan pemilik']);

    // no fallback to the demo cases: B and the legacy customer start empty; the legacy customer is not the demo customer
    expect((await call.list(fresh.b.token)).data).toMatchObject({ data: [], total: 0 });
    expect((await call.list(fresh.legacy.token)).data).toMatchObject({ data: [], total: 0 });
    expect(await call.detail(fresh.legacy.token, 1)).toMatchObject({ status: 404 });
    expect(await call.detail(fresh.legacy.token, 2)).toMatchObject({ status: 404 });
    expect(await call.reply(fresh.legacy.token, 2, 'x')).toMatchObject({ status: 404 });
    expect((await call.list(fresh.demo.token)).data.data.map((item) => item.caseId)).toEqual([2, 1]);

    // no token, an unknown token, an expired one and an ended session: 401 on all four operations, nothing read or written
    const unauthenticated = { none: null, unknown: 'test-only-token', expired: expired.token };
    const codes = { none: 'AUTH_REQUIRED', unknown: 'TOKEN_INVALID', expired: 'TOKEN_EXPIRED' };
    for (const [name, token] of Object.entries(unauthenticated)) {
      for (const answer of [await call.list(token), await call.detail(token, 2), await call.open(token, OPEN), await call.reply(token, 2, 'x')]) {
        expect(answer, name).toMatchObject({ status: 401, code: codes[name] });
        expect(leaks(answer), name).toBe(false);
      }
    }
    expect((await call.detail(fresh.demo.token, 2)).data.messages).toHaveLength(4); // nothing was written to the demo case
    expect((await call.list(fresh.a.token)).data.total).toBe(1);

    // staff: 403 on every route, with no case content in it
    for (const answer of [await call.list(fresh.staff.token), await call.detail(fresh.staff.token, 9), await call.open(fresh.staff.token, OPEN), await call.reply(fresh.staff.token, 9, 'x')]) {
      expect(answer).toMatchObject({ status: 403, code: 'CUSTOMERS_ONLY' });
      expect(leaks(answer)).toBe(false);
    }
  });

  it('a case a caller opens is THAT caller\'s, whatever the request says; ids and numbers never collide between callers', async () => {
    const a = registered('opens_a');
    const b = registered('opens_b');
    const legacy = signedIn(LEGACY_CUSTOMER);
    const made = [];
    for (const caller of [a, b, legacy, signedIn(DEMO)]) made.push({ caller, answer: await call.open(caller.token, { ...OPEN, subject: `Pertanyaan milik ${caller.userId}` }) });
    expect(made.map(({ answer }) => answer.status)).toEqual([201, 201, 201, 201]);
    expect(new Set(made.map(({ answer }) => answer.data.caseId)).size).toBe(4);
    expect(new Set(made.map(({ answer }) => answer.data.caseNumber)).size).toBe(4);
    for (const { caller, answer } of made) {
      expect((await call.detail(caller.token, answer.data.caseId)).data.subject).toBe(`Pertanyaan milik ${caller.userId}`);
      for (const other of made.filter((item) => item.caller !== caller)) expect(await call.detail(caller.token, other.answer.data.caseId)).toMatchObject({ status: 404, code: 'CASE_NOT_FOUND' });
    }
    // fields that would name another owner are not accepted at all (the contract has none): strict body
    for (const extra of [{ userId: 1 }, { customerId: 1 }, { caseId: 1 }, { authorType: 'STAFF' }, { status: 'RESOLVED' }, { assignedTo: 3 }]) expect(await call.open(a.token, { ...OPEN, ...extra })).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    expect(await call.reply(a.token, made[0].answer.data.caseId, 'x')).toMatchObject({ status: 201 });
    expect((await call.detail(a.token, made[0].answer.data.caseId)).data.messages.every((message) => message.authorType === 'CUSTOMER')).toBe(true);
  });

  it('a reply can not pose as the team: the author of what a customer writes is always CUSTOMER', async () => {
    const a = registered('author_a');
    const opened = (await call.open(a.token, OPEN)).data;
    const answer = await outcome(client.post(`/support/cases/${opened.caseId}/messages`, { body: 'Saya staf', authorType: 'STAFF' }, as(a.token)));
    expect(answer).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    expect((await call.reply(a.token, opened.caseId, 'Saya staf')).data.messages.map((message) => message.authorType)).toEqual(['CUSTOMER', 'CUSTOMER']);
  });

  it('the validation answer of a write does not echo what the caller typed (no text of a message in an error)', async () => {
    const a = registered('echo_a');
    const secretBody = { ...OPEN, subject: 'abcd', message: `${SECRET} `.repeat(10) };
    const answer = await call.open(a.token, secretBody);
    expect(answer.status).toBe(400);
    expect(JSON.stringify(answer)).not.toContain(SECRET);
    const reply = await call.reply(a.token, 1, SECRET);
    expect(JSON.stringify(reply)).not.toContain(SECRET);
  });
});
