// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from './appError.js';
import { STAFF_MODERATION_WRITE_OPERATIONS, matchStaffModerationOperation } from './staffModerationWritePolicy.js';
import { createStaffModerationApi } from './staffModerationApi.js';
import { createStaffModerationWriteApi } from './staffModerationWriteApi.js';
import { createStaffModerationWriteTransport } from './staffModerationWriteTransport.js';

/** Batch 21e: the Staff Moderation write boundary: exactly three POSTs, sent once, never replayed, honest about what it can not know; and the reads that go with it. */
const REASON = 'Alasan keputusan yang cukup panjang.';
const restriction = (extra = {}) => ({ restrictionId: 70, scope: 'POSTING', startsAt: '2026-12-20T01:00:00Z', endsAt: null, reason: REASON, decidedBy: 'HUMAN', sourceActionId: null, active: true, revokedAt: null, revokeReason: null, ...extra });
const decision = (extra = {}) => ({ actionId: 11, action: 'WARN', reason: REASON, postId: 202, postRevisionId: 202001, revisionNo: 1, postStatus: 'PUBLISHED', reportId: null, closedReportIds: [], restriction: null, createdAt: '2026-12-20T01:00:00Z', ...extra });
const DECIDE = '/staff/moderation/revisions/202001/actions';
const GRANT = '/staff/moderation/users/102/restrictions';
const REVOKE = '/staff/moderation/restrictions/70/revoke';
const answers = {
  actions: { status: 201, data: decision() },
  restrictions: { status: 201, data: restriction() },
  revoke: { status: 201, data: restriction({ active: false, revokedAt: '2026-12-20T02:00:00Z', revokeReason: REASON }) },
};

function setup({ post, auth = { status: 'authenticated', generation: 1 } } = {}) {
  const state = { ...auth };
  const calls = { post: vi.fn(post ?? (async (path) => answers[path.split('/').at(-1)])) };
  const transport = createStaffModerationWriteTransport({ transport: calls, getAuth: () => ({ ...state }) });
  return { transport, calls, state };
}
const failure = (promise) => promise.then(() => null, (error) => error);
const refused = (status, code = 'POST_REMOVED') => new AppError('x', { status, code });

describe('the allowlist (closed: three POSTs)', () => {
  it('names exactly decide, grantRestriction and revokeRestriction', () => {
    expect(STAFF_MODERATION_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['decide', 'grantRestriction', 'revokeRestriction']);
    expect(Object.isFrozen(STAFF_MODERATION_WRITE_OPERATIONS)).toBe(true);
  });

  it('matches only POST on the three paths of the OpenAPI with a plain positive id', () => {
    expect(matchStaffModerationOperation('POST', DECIDE)).toMatchObject({ id: 202001, operation: { name: 'decide' } });
    expect(matchStaffModerationOperation('POST', GRANT)).toMatchObject({ id: 102, operation: { name: 'grantRestriction' } });
    expect(matchStaffModerationOperation('POST', REVOKE)).toMatchObject({ id: 70, operation: { name: 'revokeRestriction' } });
    for (const [method, path] of [
      ['GET', DECIDE], ['PUT', DECIDE], ['PATCH', GRANT], ['DELETE', REVOKE], ['post', DECIDE], [null, DECIDE],
      ['POST', '/staff/moderation/actions'], ['POST', '/staff/moderation/queue'], ['POST', '/staff/moderation/revisions/202001'], ['POST', '/staff/moderation/revisions/202001/attachments/1'],
      ['POST', '/staff/moderation/revisions/202001/actions/1'], ['POST', '/staff/moderation/revisions/202001/delete'], ['POST', '/staff/moderation/users/102'], ['POST', '/staff/moderation/restrictions/70'],
      ['POST', '/staff/moderation/restrictions/70/restore'], ['POST', '/staff/moderation/users/102/restrictions/70/revoke'],
      ['POST', `${DECIDE}?x=1`], ['POST', '/staff/moderation/revisions/0/actions'], ['POST', '/staff/moderation/revisions/-1/actions'], ['POST', '/staff/moderation/revisions/01/actions'], ['POST', '/staff/moderation/revisions/1.5/actions'],
      ['POST', '/staff/moderation/revisions/abc/actions'], ['POST', '/staff/moderation/revisions/99999999999999999/actions'], ['POST', '/staff/moderation/revisions/../x/actions'], ['POST', '//staff/moderation/users/1/restrictions'],
      ['POST', '/posts/202/reports'], ['POST', '/posts'], ['POST', '/support/cases'], ['POST', '/staff/support/cases/5/assign'], ['POST', '/staff/ops/outbox/5/replay'], ['POST', '/orders'], ['POST', DECIDE + 'a'.repeat(200)],
    ]) expect(matchStaffModerationOperation(method, path), `${method} ${path}`).toBeNull();
  });
});

describe('what is refused BEFORE anything is sent', () => {
  const D = { action: 'WARN', reason: REASON };
  it.each([
    ['GET', DECIDE, { generation: 1 }],
    ['POST', '/posts/202/reports', { body: { revisionNo: 1, reasonCode: 'SPAM' }, generation: 1 }],
    ['POST', DECIDE, { generation: 1 }],
    ['POST', DECIDE, { body: null, generation: 1 }],
    ['POST', DECIDE, { body: D, generation: 1, headers: { 'Idempotency-Key': 'x' } }],
    ['POST', DECIDE, { body: D, generation: 1, idempotencyKey: 'x' }],
    ['POST', DECIDE, { body: D, generation: 1, replay: 'safe' }],
    ['POST', DECIDE, { body: D, generation: 1, query: { a: 1 } }],
    ['POST', DECIDE, { body: D }],
    ['POST', DECIDE, { body: D, generation: -1 }],
    ['POST', DECIDE, { body: D, generation: 1, signal: {} }],
    ['POST', DECIDE, { body: { ...D, extra: 1 }, generation: 1 }],
    ['POST', DECIDE, { body: { action: 'WARN' }, generation: 1 }],
    ['POST', DECIDE, { body: { action: 'DELETE', reason: REASON }, generation: 1 }],
    ['POST', DECIDE, { body: { action: 'WARN', reason: 'pendek' }, generation: 1 }],
    ['POST', DECIDE, { body: { action: 'WARN', reason: `  ${REASON}  ` }, generation: 1 }],
    ['POST', DECIDE, { body: { action: 'WARN', reason: 'a'.repeat(401) }, generation: 1 }],
    ['POST', DECIDE, { body: { action: 'WARN', reason: 'é'.repeat(201) }, generation: 1 }],
    ['POST', DECIDE, { body: { ...D, reportId: 0 }, generation: 1 }],
    ['POST', DECIDE, { body: { ...D, reportId: '3' }, generation: 1 }],
    ['POST', DECIDE, { body: { ...D, restriction: { scope: 'POSTING' } }, generation: 1 }],
    ['POST', DECIDE, { body: { action: 'RESTRICT', reason: REASON }, generation: 1 }],
    ['POST', DECIDE, { body: { action: 'RESTRICT', reason: REASON, restriction: { scope: 'ACCOUNT_ACCESS' } }, generation: 1 }],
    ['POST', DECIDE, { body: { action: 'RESTRICT', reason: REASON, restriction: { scope: 'POSTING', durationDays: 366 } }, generation: 1 }],
    ['POST', DECIDE, { body: { action: 'RESTRICT', reason: REASON, restriction: { scope: 'POSTING', durationDays: 1.5 } }, generation: 1 }],
    ['POST', DECIDE, { body: { action: 'RESTRICT', reason: REASON, restriction: { scope: 'POSTING', userId: 3 } }, generation: 1 }],
    ['POST', GRANT, { body: { scope: 'POSTING' }, generation: 1 }],
    ['POST', GRANT, { body: { scope: 'ACCOUNT_ACCESS', reason: REASON }, generation: 1 }],
    ['POST', GRANT, { body: { scope: 'POSTING', reason: REASON, durationDays: 0 }, generation: 1 }],
    ['POST', GRANT, { body: { scope: 'POSTING', reason: REASON, userId: 1 }, generation: 1 }],
    ['POST', REVOKE, { body: {}, generation: 1 }],
    ['POST', REVOKE, { body: { reason: REASON, scope: 'POSTING' }, generation: 1 }],
    ['POST', REVOKE, { body: { reason: 'curto' }, generation: 1 }],
    ['POST', REVOKE, 'texto'],
    ['POST', REVOKE, null],
  ])('%s %s %j is INVALID_REQUEST and sends nothing', async (method, path, input) => {
    const { transport, calls } = setup();
    const error = await failure(transport.request(method, path, input));
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(calls.post).not.toHaveBeenCalled();
  });

  it('refuses a request when the session is not the generation it started under (sent: false, not uncertain)', async () => {
    const { transport, calls } = setup({ auth: { status: 'authenticated', generation: 2 } });
    expect(await failure(transport.request('POST', DECIDE, { body: { action: 'WARN', reason: REASON }, generation: 1 }))).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: false });
    expect(calls.post).not.toHaveBeenCalled();
  });

  it('needs a transport with post and a getAuth; offers no put, delete or patch', () => {
    expect(() => createStaffModerationWriteTransport({ transport: {}, getAuth: () => ({}) })).toThrow(TypeError);
    expect(() => createStaffModerationWriteTransport({ transport: { post: vi.fn() } })).toThrow(TypeError);
    expect(Object.keys(setup().transport).sort()).toEqual(['isCurrent', 'request']);
  });
});

describe('what is sent', () => {
  it.each([
    ['decide', DECIDE, { action: 'WARN', reason: REASON }, 'actions'],
    ['grantRestriction', GRANT, { scope: 'POSTING', reason: REASON }, 'restrictions'],
    ['revokeRestriction', REVOKE, { reason: REASON }, 'revoke'],
  ])('%s: ONE POST with the Bearer option, replay never, the generation, no header and no Idempotency-Key', async (name, path, body) => {
    const { transport, calls } = setup();
    const result = await transport.request('POST', path, { body, generation: 1 });
    expect(result.operation).toBe(name);
    expect(calls.post).toHaveBeenCalledTimes(1);
    expect(calls.post).toHaveBeenCalledWith(path, body, { auth: 'bearer', replay: 'never', generation: 1 });
    expect(JSON.stringify(calls.post.mock.calls)).not.toMatch(/idempotency|headers/i);
  });

  it('shares ONE request among identical calls while one is on the wire (a double click) and sends again only after it ended', async () => {
    let release;
    const { transport, calls } = setup({ post: () => new Promise((resolve) => { release = () => resolve(answers.actions); }) });
    const body = { action: 'WARN', reason: REASON };
    const first = transport.request('POST', DECIDE, { body, generation: 1 });
    const second = transport.request('POST', DECIDE, { body, generation: 1 });
    release();
    await Promise.all([first, second]);
    expect(calls.post).toHaveBeenCalledTimes(1);
    calls.post.mockImplementation(async () => answers.actions);
    await transport.request('POST', DECIDE, { body, generation: 1 });
    expect(calls.post).toHaveBeenCalledTimes(2);
  });
});

describe('what a failure means: refused, or uncertain', () => {
  const body = { action: 'WARN', reason: REASON };
  it.each([[400], [401], [403], [404], [409]])('a documented %i is NOT uncertain: nothing was done', async (status) => {
    const { transport } = setup({ post: async () => { throw refused(status); } });
    expect(await failure(transport.request('POST', DECIDE, { body, generation: 1 }))).toMatchObject({ status, outcomeUncertain: false });
  });

  it.each([[500], [502], [503], [504], [429], [418]])('a %i is UNCERTAIN: the server may have saved it', async (status) => {
    const { transport } = setup({ post: async () => { throw refused(status, 'INTERNAL_ERROR'); } });
    expect(await failure(transport.request('POST', DECIDE, { body, generation: 1 }))).toMatchObject({ status, outcomeUncertain: true });
  });

  it('a lost connection keeps the mark of the HTTP client (uncertain) and is not sent again', async () => {
    const { transport, calls } = setup({ post: async () => { throw new AppError('x', { code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true }); } });
    expect(await failure(transport.request('POST', REVOKE, { body: { reason: REASON }, generation: 1 }))).toMatchObject({ code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true });
    expect(calls.post).toHaveBeenCalledTimes(1);
  });

  it('a session that changed while it was on the wire discards the answer: uncertain, never applied', async () => {
    const { transport, state } = setup({ post: async () => { state.generation = 2; return answers.actions; } });
    expect(await failure(transport.request('POST', DECIDE, { body, generation: 1 }))).toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED, outcomeUncertain: true });
  });

  it('a success of another status than the one of the contract is INVALID_RESPONSE and uncertain (it may have been done)', async () => {
    const { transport } = setup({ post: async () => ({ status: 200, data: decision() }) });
    expect(await failure(transport.request('POST', DECIDE, { body, generation: 1 }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
  });

  it('never puts the reason into an error', async () => {
    const { transport } = setup({ post: async () => ({ status: 201, data: { nonsense: true } }) });
    const error = await failure(transport.request('POST', DECIDE, { body, generation: 1 }));
    expect(error).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
    expect(`${error.message} ${JSON.stringify(error.details ?? '')}`).not.toContain(REASON);
  });
});

describe('an answer must be about what was asked (else INVALID_RESPONSE, uncertain)', () => {
  const run = async (path, body, data, status = 201) => failure(setup({ post: async () => ({ status, data }) }).transport.request('POST', path, { body, generation: 1 }));
  const bad = { code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true };

  it('a decision about another revision, another action, another reason or another report', async () => {
    const body = { action: 'WARN', reason: REASON };
    expect(await run(DECIDE, body, decision())).toBeNull();
    expect(await run(DECIDE, body, decision({ postRevisionId: 203001 }))).toMatchObject(bad);
    expect(await run(DECIDE, body, decision({ action: 'KEEP' }))).toMatchObject(bad);
    expect(await run(DECIDE, body, decision({ reason: 'outra razao qualquer aqui' }))).toMatchObject(bad);
    expect(await run(DECIDE, { ...body, reportId: 9 }, decision({ reportId: 8 }))).toMatchObject(bad);
    expect(await run(DECIDE, { ...body, reportId: 9 }, decision({ reportId: 9 }))).toBeNull();
    expect(await run(DECIDE, body, decision({ restriction: restriction() }))).toMatchObject(bad); // WARN grants nothing
  });

  it('HIDE must leave the post HIDDEN and REMOVE REMOVED; RESTRICT must carry the restriction that was asked, as the decision\'s own', async () => {
    expect(await run(DECIDE, { action: 'HIDE', reason: REASON }, decision({ action: 'HIDE', postStatus: 'HIDDEN' }))).toBeNull();
    expect(await run(DECIDE, { action: 'HIDE', reason: REASON }, decision({ action: 'HIDE', postStatus: 'PUBLISHED' }))).toMatchObject(bad);
    expect(await run(DECIDE, { action: 'REMOVE', reason: REASON }, decision({ action: 'REMOVE', postStatus: 'REMOVED' }))).toBeNull();
    expect(await run(DECIDE, { action: 'REMOVE', reason: REASON }, decision({ action: 'REMOVE', postStatus: 'HIDDEN' }))).toMatchObject(bad);
    const ask = { action: 'RESTRICT', reason: REASON, restriction: { scope: 'POSTING', durationDays: 7 } };
    const week = restriction({ sourceActionId: 11, endsAt: '2026-12-27T01:00:00Z' });
    expect(await run(DECIDE, ask, decision({ action: 'RESTRICT', restriction: week }))).toBeNull();
    expect(await run(DECIDE, ask, decision({ action: 'RESTRICT', restriction: null }))).toMatchObject(bad);
    expect(await run(DECIDE, ask, decision({ action: 'RESTRICT', restriction: { ...week, scope: 'COMMENTING' } }))).toMatchObject(bad);
    expect(await run(DECIDE, ask, decision({ action: 'RESTRICT', restriction: { ...week, endsAt: null } }))).toMatchObject(bad);
    expect(await run(DECIDE, ask, decision({ action: 'RESTRICT', restriction: { ...week, endsAt: '2026-12-28T01:00:00Z' } }))).toMatchObject(bad);
    expect(await run(DECIDE, ask, decision({ action: 'RESTRICT', restriction: { ...week, sourceActionId: 99 } }))).toMatchObject(bad);
    expect(await run(DECIDE, ask, decision({ action: 'RESTRICT', restriction: { ...week, active: false } }))).toMatchObject(bad);
  });

  it('a new restriction must be the scope, reason and length that were asked; a revoke must be the restriction that was named, ended, with the reason that was given', async () => {
    expect(await run(GRANT, { scope: 'POSTING', reason: REASON }, answers.restrictions.data)).toBeNull();
    expect(await run(GRANT, { scope: 'COMMENTING', reason: REASON }, answers.restrictions.data)).toMatchObject(bad);
    expect(await run(GRANT, { scope: 'POSTING', reason: REASON, durationDays: 3 }, answers.restrictions.data)).toMatchObject(bad); // asked 3 days, got no end
    expect(await run(GRANT, { scope: 'POSTING', reason: REASON, durationDays: 3 }, restriction({ endsAt: '2026-12-23T01:00:00Z' }))).toBeNull();
    expect(await run(GRANT, { scope: 'POSTING', reason: REASON }, restriction({ decidedBy: 'SYSTEM' }))).toMatchObject(bad);
    expect(await run(REVOKE, { reason: REASON }, answers.revoke.data)).toBeNull();
    expect(await run(REVOKE, { reason: REASON }, restriction({ restrictionId: 71, active: false, revokedAt: '2026-12-20T02:00:00Z', revokeReason: REASON }))).toMatchObject(bad); // another restriction
    expect(await run(REVOKE, { reason: REASON }, answers.restrictions.data)).toMatchObject(bad); // still active
    expect(await run(REVOKE, { reason: REASON }, restriction({ active: false, revokedAt: '2026-12-20T02:00:00Z', revokeReason: 'outra razao qualquer aqui' }))).toMatchObject(bad);
  });
});

describe('the write API', () => {
  it('sends exactly the body of each call and needs a positive whole id', async () => {
    const { transport, calls } = setup();
    const api = createStaffModerationWriteApi({ writeTransport: transport });
    await api.decide({ postRevisionId: 202001, action: 'WARN', reason: REASON, generation: 1 });
    await api.grantRestriction({ userId: 102, scope: 'POSTING', reason: REASON, durationDays: null, generation: 1 });
    await api.revokeRestriction({ restrictionId: 70, reason: REASON, generation: 1 });
    expect(calls.post.mock.calls.map(([path, body]) => [path, body])).toEqual([[DECIDE, { action: 'WARN', reason: REASON }], [GRANT, { scope: 'POSTING', reason: REASON }], [REVOKE, { reason: REASON }]]);
    for (const call of [() => api.decide({ postRevisionId: 0 }), () => api.grantRestriction({ userId: '1' }), () => api.revokeRestriction({ restrictionId: 1.5 })]) expect(await failure(call())).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(calls.post).toHaveBeenCalledTimes(3);
    expect(() => createStaffModerationWriteApi({})).toThrow(TypeError);
    expect(Object.keys(api)).toEqual(['decide', 'grantRestriction', 'revokeRestriction']);
  });
});

describe('the reads', () => {
  const queueItem = { postRevisionId: 202001, postId: 202, parentPostId: null, revisionNo: 1, isCurrentRevision: true, postStatus: 'PUBLISHED', authorHandle: 'arif_s', openReports: 1, reportReasons: ['SPAM'], flags: [], waitingSince: '2026-12-10T01:00:00Z' };
  const revision = (extra = {}) => ({
    postRevisionId: 202001, postId: 202, revisionNo: 1, isCurrentRevision: true, post: { postId: 202, status: 'PUBLISHED', currentRevisionNo: 1, parentPostId: null }, author: { userId: 102, username: 'arif_s', handle: 'arif_s', displayName: 'Arif S.' },
    textFormat: 'PLAIN', content: { title: null, body: '<img src=x onerror=alert(1)> teks', thesis: null, riskStatement: null, evidenceText: null, investmentHorizon: null, conflictDisclosure: 'Tidak ada.', sponsored: true, sponsorName: 'X' },
    revisions: [{ postRevisionId: 202001, revisionNo: 1, createdAt: '2026-12-09T01:00:00Z' }], reports: [], flags: [], actions: [], authorRestrictions: [], attachments: [], researchLinks: [], ...extra,
  });
  const apiOf = (data, headers) => createStaffModerationApi({ get: vi.fn(async () => ({ data, headers })) });

  it('reads the queue strictly: an item that is not what the contract says refuses the whole answer', async () => {
    expect((await apiOf({ data: [queueItem], page: 1, pageSize: 20, total: 1 }).listQueue()).items).toHaveLength(1);
    for (const broken of [{ ...queueItem, postRevisionId: 0 }, { ...queueItem, isCurrentRevision: 'yes' }, { ...queueItem, waitingSince: 'yesterday' }, { ...queueItem, openReports: -1 }, { ...queueItem, authorHandle: '' }]) {
      expect(await failure(apiOf({ data: [broken], page: 1, pageSize: 20, total: 1 }).listQueue())).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    }
    expect(await failure(apiOf({ data: [queueItem], page: 2, pageSize: 20, total: 1 }).listQueue())).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE }); // another page than asked
    expect(await failure(apiOf({ data: [queueItem, queueItem], page: 1, pageSize: 20, total: 2 }).listQueue())).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    expect(await failure(apiOf({}).listQueue({ page: 0 }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
  });

  it('reads a revision: guaranteed fields strictly, the sponsorship flags of the backend not at all', async () => {
    const read = await apiOf(revision()).getRevision({ postRevisionId: 202001 });
    expect(read.content).toEqual({ title: null, body: '<img src=x onerror=alert(1)> teks', thesis: null, riskStatement: null, evidenceText: null, investmentHorizon: null, conflictDisclosure: 'Tidak ada.' });
    expect(JSON.stringify(read)).not.toMatch(/sponsor/);
    for (const broken of [revision({ postRevisionId: 5 }), revision({ textFormat: 'HTML' }), revision({ isCurrentRevision: false }), revision({ post: { postId: 202, status: 'PUBLISHED', currentRevisionNo: 'x', parentPostId: null } }), revision({ revisions: [] }), revision({ authorRestrictions: [{ restrictionId: 1, scope: 'EVERYTHING' }] }), revision({ author: null })]) {
      expect(await failure(apiOf(broken).getRevision({ postRevisionId: 202001 })), JSON.stringify(broken).slice(0, 80)).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    }
  });

  it('reads the loosely typed lists one by one: an unreadable report, flag or decision is left out and counted, never half shown', async () => {
    const read = await apiOf(revision({
      reports: [{ reportId: 1, reporter: { userId: 811, username: 'pelapor' }, reasonCode: 'SPAM', detail: null, status: 'OPEN', createdAt: '2026-12-10T01:00:00Z' }, { reportId: 0, reasonCode: 'SPAM' }, 'bukan objek', { reportId: 3, reasonCode: 'SPAM', detail: 5, status: 'OPEN', createdAt: '2026-12-10T01:00:00Z' }],
      flags: [{ flagId: 1, detectorCode: 'SIM-GUARANTEE', reasonCode: 'GUARANTEED_PROFIT', score: 0.95, evidence: { field: 'body', phrase: 'pasti untung', text: 'TEKS PENGGUNA', other: 1 }, detectedAt: '2026-12-10T01:00:00Z' }, { flagId: 2, score: 7 }],
      actions: [{ actionId: 1, action: 'WARN', reason: REASON, actorType: 'HUMAN', moderatorUsername: 'dina', reportId: null, createdAt: '2026-12-10T01:00:00Z' }, { actionId: 2, action: 'ERASE', reason: REASON, actorType: 'HUMAN', createdAt: '2026-12-10T01:00:00Z' }],
    })).getRevision({ postRevisionId: 202001 });
    expect(read.reports.map((report) => report.reportId)).toEqual([1]);
    expect(read.unreadableReports).toBe(3);
    expect(read.flags).toHaveLength(1);
    expect(read.flags[0].evidence).toEqual({ field: 'body', phrase: 'pasti untung' }); // only the fields that are known
    expect(read.unreadableFlags).toBe(1);
    expect(read.actions.map((action) => action.actionId)).toEqual([1]);
    expect(read.unreadableActions).toBe(1);
  });

  it('refuses an attachment whose url is not the one of the contract', async () => {
    const attachment = { attachmentId: 5, fileId: 7, type: 'image/png', status: 'CLEAN', sizeBytes: 10, url: '/api/v1/staff/moderation/revisions/202001/attachments/5' };
    expect((await apiOf(revision({ attachments: [attachment] })).getRevision({ postRevisionId: 202001 })).attachments).toHaveLength(1);
    expect(await failure(apiOf(revision({ attachments: [{ ...attachment, url: 'https://evil.example/x' }] })).getRevision({ postRevisionId: 202001 }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
  });

  it('reads restrictions and refuses an answer about another user', async () => {
    const answer = { userId: 102, username: 'arif_s', activeScopes: ['POSTING'], data: [restriction()] };
    expect((await apiOf(answer).listRestrictions({ userId: 102 })).data).toHaveLength(1);
    expect(await failure(apiOf({ ...answer, userId: 103 }).listRestrictions({ userId: 102 }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    expect(await failure(apiOf({ ...answer, data: [restriction({ active: true, revokedAt: '2026-12-20T02:00:00Z' })] }).listRestrictions({ userId: 102 }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
  });

  it('hands an attachment over only as a checked Blob under the app\'s own name, never the server\'s', async () => {
    const headers = (type, sha = '') => new Headers({ 'Content-Type': type, 'Content-Disposition': 'attachment; filename="../../evil.exe"', ...(sha ? { 'X-Document-SHA256': sha } : {}) });
    const blob = new Blob([Uint8Array.from([1, 2, 3])], { type: 'image/png' });
    const file = await apiOf(blob, headers('image/png')).downloadAttachment({ postRevisionId: 202001, attachmentId: 5 });
    expect(file.filename).toBe('BIONS-lampiran-202001-5.png');
    expect(file.type).toBe('image/png');
    const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([1, 2, 3])))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    expect((await apiOf(blob, headers('image/png', hex)).downloadAttachment({ postRevisionId: 202001, attachmentId: 5 })).filename).toBe('BIONS-lampiran-202001-5.png');
    expect(await failure(apiOf(blob, headers('image/png', 'a'.repeat(64))).downloadAttachment({ postRevisionId: 202001, attachmentId: 5 }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    expect(await failure(apiOf(blob, headers('image/png', 'xyz')).downloadAttachment({ postRevisionId: 202001, attachmentId: 5 }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    for (const type of ['text/html', 'image/svg+xml', 'application/x-msdownload', 'application/octet-stream', '']) expect(await failure(apiOf(blob, headers(type)).downloadAttachment({ postRevisionId: 202001, attachmentId: 5 })), type).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    expect(await failure(apiOf(new Blob([]), headers('image/png')).downloadAttachment({ postRevisionId: 202001, attachmentId: 5 }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    expect(await failure(apiOf('texto', headers('image/png')).downloadAttachment({ postRevisionId: 202001, attachmentId: 5 }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
  });

  it('asks the transport for the file as a download of the two ids and nothing else', async () => {
    const get = vi.fn(async () => ({ data: new Blob([new Uint8Array([1])]), headers: new Headers({ 'Content-Type': 'application/pdf' }) }));
    await createStaffModerationApi({ get }).downloadAttachment({ postRevisionId: 202001, attachmentId: 5 });
    expect(get).toHaveBeenCalledWith('/staff/moderation/revisions/202001/attachments/5', { signal: undefined });
  });
});
