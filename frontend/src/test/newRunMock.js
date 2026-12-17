import { delay, http, HttpResponse } from 'msw';
import { apiPath, errorResponse, jsonResponse } from '../mocks/http.js';
import { parseRouteId } from '../utils/identifiers.js';

/**
 * A MOCK of POST /accounts/{accountId}/runs, GET /requests/{key}?operation=RESET_RUN and GET /accounts/{accountId} for the isolated tests of Batch 15c (tests only; nothing in the application imports this file, and the normal mock API has NO new-run handler:
 * src/mocks/handlers/accounts.js is read only).
 *
 * WHERE EACH BEHAVIOUR COMES FROM (so no test mistakes the mock for the real server):
 *  - OpenAPI (backend/docs/openapi.yaml): the path, the `Idempotency-Key` header (UUID, required), the REQUIRED strict body `{ currentPaperRunId }`, `201` with `{ accountId, previousPaperRunId, paperRunId, startedAt, rulesVersion, startingCash }`, `409 RUN_RESET_BLOCKED` while the
 *    run has open orders, reservations, unsettled trades or pending transfers (`details` "lists them"), `409 PAPER_RUN_CLOSED` for a run that is not the active one, a stored 409 replayed with `Idempotency-Replayed` for the same key and the same request,
 *    `409 IDEMPOTENCY_KEY_REUSED` for the same key with another request, `GET /requests/{key}` with a required `operation` query whose enum has RESET_RUN and its 404 REQUEST_NOT_FOUND ("this user's"), and `GET /accounts/{id}` with all the account's runs.
 *  - BACKEND CODE ONLY (modules/accounts/accounts.service.js resetRun, accounts.repository.js countResetBlockers; read, never run; NOT a public contract): the four blockers OPEN_ORDERS, ACTIVE_RESERVATIONS, UNSETTLED_FILLS, PENDING_TRANSFERS, and the `details` of the refusal
 *    as `[{ blocker, count }]` for the ones above zero (a shape that is NOT the Error schema of the OpenAPI); 404 ACCOUNT_NOT_FOUND / PAPER_RUN_NOT_FOUND; `409 ACCOUNT_NOT_ACTIVE`; the old run becomes ARCHIVED with an end time, the new run is ACTIVE and gets the next id;
 *    a receipt that is stored for a 201 and for a stored 409 (resourceType 'paper_run', resourceKey the new run id) and not for a 404.
 *  - TEST MECHANISM, NOT AN API GUARANTEE: the `directive` function (it makes a call answer 503, a lost connection, a slow answer, an unreadable answer, an answer about another account, another previous run, ...), the `readDirective` function, `setBlockers`, `archiveBehindBack`
 *    (the run is replaced by "another tab"), the run ids, the dates, the ILLUSTRATIVE starting cash `1000000.00`, and the empty `details` of the other errors. Nothing here proves how the real server behaves beyond what the OpenAPI says.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NOW = '2026-12-17T05:00:00Z';
export const ILLUSTRATIVE_STARTING_CASH = '1000000.00';
const BLOCKERS = ['OPEN_ORDERS', 'ACTIVE_RESERVATIONS', 'UNSETTLED_FILLS', 'PENDING_TRANSFERS'];

/** A well-formed run of the OpenAPI schema Run. */
export const makeRun = (over = {}) => ({ paperRunId: 2, status: 'ACTIVE', startedAt: '2026-12-01T01:30:00Z', endedAt: null, rulesVersion: 'SIM-RULES-1.2', engineVersion: 'ENGINE-1', cashAvailabilityPolicy: 'SETTLED_ONLY', ...over });

const fingerprintOf = (accountId, body) => JSON.stringify(['RESET_RUN', accountId, body.currentPaperRunId]);

/**
 * @param {object} [options]
 * @param {{ accountId: number, status?: string, runs: object[] }[]} [options.accounts] the accounts the mock holds (default: account 1 with run 1 ARCHIVED and run 2 ACTIVE)
 * @param {string | null} [options.owner] the Bearer token that owns the accounts; another token sees 404 ACCOUNT_NOT_FOUND. Null: every token.
 * @param {Record<string, number>} [options.blockers] what blocks a reset of the ACTIVE run, per blocker name above (a number above zero blocks)
 * @param {(call: { key: string, accountId: number, body: object, index: number }) => object | undefined} [options.directive] TEST MECHANISM for a POST. One of
 *   `{ refuse: { status, code, stored } }`, `{ networkError: true }`, `{ createThenNetworkError: true }` (the run IS started, the answer is lost), `{ delayMs }`, `{ unreadable: true }`, `{ otherAccount: true }` (a 201 about another account),
 *   `{ otherPrevious: true }` (a 201 that replaces another run), `{ sameRun: true }` (a 201 whose new run is the run it replaces), `{ noIdentity: true }` (a 201 without the new run's id), `{ status: 200 }` (a success that is not 201).
 * @param {(call: { key: string | null, accountId?: number, index: number, kind: 'receipt' | 'account' }) => object | undefined} [options.readDirective] TEST MECHANISM for the two reads: `{ networkError }`, `{ delayMs }`, `{ hide: true }` (404), `{ status: 503 }`,
 *   `{ receipt: 'wrongOperation' | 'wrongKey' | 'badBody' | 'badResource' | 'otherAccount' | 'otherPrevious' | 'storedRefusalUnknown' | 'status200Rejected' | 'unknownOutcome' }`, `{ account: 'missing' | 'other' | 'unreadable' | 'noNewRun' | 'previousStillActive' }`.
 * @param {Set<string>} [options.expiredTokens] Bearer tokens the mock calls expired (401 TOKEN_EXPIRED)
 */
export function createNewRunMock({ accounts, owner = null, blockers = {}, directive, readDirective, expiredTokens = new Set() } = {}) {
  const seed = accounts ?? [{ accountId: 1, status: 'ACTIVE', runs: [makeRun({ paperRunId: 1, status: 'ARCHIVED', endedAt: '2026-11-30T01:00:00Z' }), makeRun({ paperRunId: 2 })] }];
  const held = new Map(seed.map((account) => [account.accountId, { ...account, runs: account.runs.map((run) => ({ ...run })) }]));
  const blocking = { ...blockers };
  const receipts = new Map(); // key -> { fingerprint, status, body, owner, accountId }
  const calls = []; // every POST that reached the mock past the auth and key checks
  const reads = []; // every GET the mock answered
  let nextRunId = Math.max(0, ...seed.flatMap((account) => account.runs.map((run) => run.paperRunId))) + 1;

  const tokenOf = (request) => (request.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  const authFailure = (token) => {
    if (!token) return errorResponse({ status: 401, code: 'AUTH_REQUIRED', message: 'Please sign in.' });
    if (expiredTokens.has(token)) return errorResponse({ status: 401, code: 'TOKEN_EXPIRED', message: 'Your sign-in has expired.' });
    return null;
  };
  const visible = (accountId, token) => (held.has(accountId) && (owner === null || owner === token) ? held.get(accountId) : null);

  /** The run is replaced by "another tab": the active run becomes ARCHIVED and a new run is ACTIVE, without any request of the test's attempt. A TEST MECHANISM. */
  function archiveBehindBack(accountId) {
    const account = held.get(accountId);
    for (const run of account.runs) if (run.status === 'ACTIVE') Object.assign(run, { status: 'ARCHIVED', endedAt: NOW });
    const run = makeRun({ paperRunId: nextRunId, startedAt: NOW });
    nextRunId += 1;
    account.runs.push(run);
    return run;
  }

  const postHandler = http.post(apiPath('/accounts/:accountId/runs'), async ({ request, params }) => {
    const token = tokenOf(request);
    const failed = authFailure(token);
    if (failed) return failed;
    const key = request.headers.get('idempotency-key');
    if (!key) return errorResponse({ status: 400, code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'Send an Idempotency-Key header (a UUID) with this request.' });
    if (!UUID.test(key)) return errorResponse({ status: 400, code: 'IDEMPOTENCY_KEY_INVALID', message: 'The Idempotency-Key header must be a UUID.' });
    const accountId = parseRouteId(params.accountId);
    if (accountId === null) return errorResponse({ status: 400, code: 'VALIDATION_FAILED', message: 'Please check the highlighted fields.' });

    const rawText = await request.text().catch(() => '');
    let body;
    try {
      body = rawText === '' ? undefined : JSON.parse(rawText);
    } catch {
      return errorResponse({ status: 400, code: 'MALFORMED_JSON', message: 'The request body is not valid JSON.' });
    }
    // The body is REQUIRED with exactly one field (OpenAPI): `{ currentPaperRunId: integer }`, nothing else.
    const bodyOk = body !== null && typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length === 1 && Number.isInteger(body.currentPaperRunId) && body.currentPaperRunId > 0;
    if (!bodyOk) return errorResponse({ status: 400, code: 'VALIDATION_FAILED', message: 'Please check the highlighted fields.' });

    calls.push({ key: key.toLowerCase(), accountId, body, headers: Object.fromEntries(request.headers.entries()), rawBody: rawText, index: calls.length });
    const call = { key: key.toLowerCase(), accountId, body, index: calls.length - 1 };

    const receipt = receipts.get(call.key);
    if (receipt) {
      if (receipt.fingerprint !== fingerprintOf(accountId, body)) return errorResponse({ status: 409, code: 'IDEMPOTENCY_KEY_REUSED', message: 'This Idempotency-Key was already used for a different request.' });
      return HttpResponse.json(receipt.body, { status: receipt.status, headers: { 'Idempotency-Replayed': 'true' } });
    }

    const plan = directive?.(call) ?? {};
    if (plan.delayMs) await delay(plan.delayMs);
    if (plan.networkError) return HttpResponse.error();
    if (plan.refuse) {
      const { status, code, stored = status === 409 } = plan.refuse;
      if (stored) receipts.set(call.key, { fingerprint: fingerprintOf(accountId, body), status, body: { error: { code, message: 'refused', details: [] } }, owner: token, accountId });
      return errorResponse({ status, code, message: 'refused' });
    }

    const account = visible(accountId, token);
    if (!account) return errorResponse({ status: 404, code: 'ACCOUNT_NOT_FOUND', message: 'Account not found.' });
    const run = account.runs.find((item) => item.paperRunId === body.currentPaperRunId);
    if (!run) return errorResponse({ status: 404, code: 'PAPER_RUN_NOT_FOUND', message: 'This simulation run does not exist for this account.' });
    const store409 = (code, details = []) => {
      receipts.set(call.key, { fingerprint: fingerprintOf(accountId, body), status: 409, body: { error: { code, message: 'refused', details } }, owner: token, accountId });
      return errorResponse({ status: 409, code, message: 'refused', details });
    };
    if (run.status !== 'ACTIVE') return store409('PAPER_RUN_CLOSED');
    if (typeof account.status === 'string' && account.status !== 'ACTIVE') return store409('ACCOUNT_NOT_ACTIVE');
    const open = BLOCKERS.filter((name) => Number.isInteger(blocking[name]) && blocking[name] > 0);
    // [backend code] the refusal is STORED, and its `details` are `[{ blocker, count }]`: a shape that is not the Error schema of the OpenAPI
    if (open.length > 0) return store409('RUN_RESET_BLOCKED', open.map((name) => ({ blocker: name, count: blocking[name] })));

    Object.assign(run, { status: 'ARCHIVED', endedAt: NOW });
    const created = makeRun({ paperRunId: nextRunId, startedAt: NOW });
    nextRunId += 1;
    account.runs.push(created);
    const answer = { accountId, previousPaperRunId: run.paperRunId, paperRunId: created.paperRunId, startedAt: NOW, rulesVersion: created.rulesVersion, startingCash: ILLUSTRATIVE_STARTING_CASH };
    receipts.set(call.key, { fingerprint: fingerprintOf(accountId, body), status: 201, body: answer, owner: token, accountId });
    if (plan.createThenNetworkError) return HttpResponse.error();
    if (plan.unreadable) return new HttpResponse('<html>not json</html>', { status: 201, headers: { 'Content-Type': 'application/json' } });
    if (plan.otherAccount) return jsonResponse({ ...answer, accountId: accountId + 1 }, { status: 201 });
    if (plan.otherPrevious) return jsonResponse({ ...answer, previousPaperRunId: answer.previousPaperRunId + 100 }, { status: 201 });
    if (plan.sameRun) return jsonResponse({ ...answer, paperRunId: answer.previousPaperRunId }, { status: 201 });
    if (plan.noIdentity) return jsonResponse({ accountId, previousPaperRunId: answer.previousPaperRunId }, { status: 201 });
    if (plan.status === 200) return jsonResponse(answer, { status: 200 });
    return jsonResponse(answer, { status: 201 });
  });

  /** GET /requests/{key}?operation=...: OpenAPI "Outcome of an earlier request". 404 REQUEST_NOT_FOUND = no finished result yet (also for another user's key). */
  const receiptHandler = http.get(apiPath('/requests/:key'), async ({ request, params }) => {
    const token = tokenOf(request);
    const failed = authFailure(token);
    if (failed) return failed;
    const key = String(params.key).toLowerCase();
    const operation = new URL(request.url).searchParams.get('operation');
    if (!UUID.test(key) || !['PLACE_ORDER', 'CANCEL_ORDER', 'TOP_UP', 'WITHDRAW', 'RESET_RUN', 'OPEN_ACCOUNT'].includes(operation)) {
      return errorResponse({ status: 400, code: 'VALIDATION_FAILED', message: 'Please check the highlighted fields.' });
    }
    reads.push({ kind: 'receipt', key, operation, index: reads.length, headers: Object.fromEntries(request.headers.entries()) });
    const plan = readDirective?.({ key, index: reads.length - 1, kind: 'receipt' }) ?? {};
    if (plan.delayMs) await delay(plan.delayMs);
    if (plan.networkError) return HttpResponse.error();
    if (plan.status) return errorResponse({ status: plan.status, code: 'SERVICE_UNAVAILABLE', message: 'busy', retryAfterSeconds: plan.retryAfterSeconds ?? null });
    const receipt = receipts.get(key);
    const notFound = () => errorResponse({ status: 404, code: 'REQUEST_NOT_FOUND', message: 'No finished request with this key yet.' });
    if (!receipt || receipt.owner !== token || operation !== 'RESET_RUN' || plan.hide) return notFound();
    const done = receipt.status === 201;
    const base = {
      operation: 'RESET_RUN', idempotencyKey: key, outcome: done ? 'COMPLETED' : 'REJECTED', httpStatus: receipt.status, response: receipt.body,
      resourceType: done ? 'paper_run' : null, resourceKey: done ? String(receipt.body.paperRunId) : null, completedAt: NOW,
    };
    const variants = {
      wrongOperation: { ...base, operation: 'PLACE_ORDER' },
      wrongKey: { ...base, idempotencyKey: '99999999-9999-4999-8999-999999999999' },
      badBody: { ...base, response: 'not a run' },
      badResource: { ...base, resourceKey: '424242' },
      otherAccount: { ...base, response: { ...receipt.body, accountId: (receipt.body.accountId ?? 0) + 1 } },
      otherPrevious: { ...base, response: { ...receipt.body, previousPaperRunId: (receipt.body.previousPaperRunId ?? 0) + 100 } },
      storedRefusalUnknown: { ...base, outcome: 'REJECTED', httpStatus: 409, response: { error: { code: 'SOMETHING_NEW', message: 'x' } }, resourceKey: null },
      status200Rejected: { ...base, outcome: 'REJECTED', httpStatus: 200, response: { error: { code: 'X', message: 'x' } } },
      unknownOutcome: { ...base, outcome: 'PENDING' },
    };
    return jsonResponse(variants[plan.receipt] ?? base);
  });

  /** GET /accounts/{accountId} for the accounts THIS mock holds: the account with all its runs (the OpenAPI schema Account + runs). */
  const accountHandler = http.get(apiPath('/accounts/:accountId'), async ({ request, params }) => {
    const token = tokenOf(request);
    const failed = authFailure(token);
    if (failed) return failed;
    const accountId = parseRouteId(params.accountId);
    reads.push({ kind: 'account', accountId, index: reads.length });
    const plan = readDirective?.({ key: null, accountId, index: reads.length - 1, kind: 'account' }) ?? {};
    if (plan.delayMs) await delay(plan.delayMs);
    if (plan.networkError) return HttpResponse.error();
    const account = visible(accountId, token);
    if (!account || plan.account === 'missing') return errorResponse({ status: 404, code: 'ACCOUNT_NOT_FOUND', message: 'Account not found.' });
    if (plan.account === 'unreadable') return new HttpResponse('<html>not json</html>', { status: 200, headers: { 'Content-Type': 'application/json' } });
    const view = { accountId, label: 'Akun simulasi', status: account.status ?? 'ACTIVE', runs: account.runs.map((run) => ({ ...run })) };
    if (plan.account === 'other') return jsonResponse({ ...view, accountId: accountId + 1 });
    if (plan.account === 'noNewRun') return jsonResponse({ ...view, runs: view.runs.filter((run) => run.status !== 'ACTIVE' || run.paperRunId === 2) });
    if (plan.account === 'previousStillActive') return jsonResponse({ ...view, runs: view.runs.map((run) => (run.paperRunId === 2 ? { ...run, status: 'ACTIVE', endedAt: null } : run)) });
    return jsonResponse(view);
  });

  return { handlers: [postHandler, receiptHandler, accountHandler], receipts, calls, reads, held, setBlockers: (next) => { for (const name of BLOCKERS) delete blocking[name]; Object.assign(blocking, next); }, archiveBehindBack };
}
