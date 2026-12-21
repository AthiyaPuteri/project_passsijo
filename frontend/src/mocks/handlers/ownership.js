import { http } from 'msw';
import { apiPath, errorResponse, fieldIssue, jsonResponse, notFound, parseId, readPagination, validationError } from '../http.js';
import { listOwnAccounts, ownAccountRead } from '../onboardingState.js';
import { isIsolatedCaller, ownerOf } from './owner.js';

/**
 * The OWNERSHIP GATE of the mock business handlers (Batch 18c, REG-07). It is registered BEFORE the business handlers. For a customer who registered in this page's life (handlers/owner.js) it
 * answers what the backend answers for somebody who owns nothing yet; for every other caller it does nothing (the resolver returns nothing, so MSW goes on to the real handler).
 *
 * A newly registered customer has no paper account until an application is approved (Batch 18d). Before that:
 *   GET /accounts                                        -> { data: [] }
 *   /accounts/{id} and everything under it (runs, cash, positions, performance, documents, statements, transfers)  -> 404 ACCOUNT_NOT_FOUND
 *   /orders, /orders/estimate, POST /orders              -> 404 ACCOUNT_NOT_FOUND;  /orders/{id} -> 404 ORDER_NOT_FOUND;  /requests/{key} -> 404 REQUEST_NOT_FOUND
 * After an application opened an account FOR THIS CUSTOMER (src/mocks/onboardingState.js), the customer OWNS it and only it: GET /accounts lists it, and its detail, cash, positions, performance, documents and orders answer a fresh run (only the
 * starting cash the mock "server" holds). Any other account id (the demo customer's, another customer's, an unknown one) stays 404. Orders, estimates and every other write on the new account are refused 403 MOCK_NEW_USER_UNSUPPORTED:
 * the mock does not simulate trading for a synthetic account.
 *   /documents/{id}...                                   -> 404 DOCUMENT_NOT_FOUND
 *   GET /notifications -> an empty page;  read-all -> { updated: 0 };  /notifications/{id}/read -> 404 NOTIFICATION_NOT_FOUND
 *   GET /watchlists -> { data: [] };  anything else under /watchlists -> 404 WATCHLIST_NOT_FOUND
 *   GET /me/devices -> { data: [] };  /me/devices/{id}... -> 404 DEVICE_NOT_FOUND
 * Writes that would change a store shared with the demo customer (a watchlist) are REFUSED with 403 MOCK_NEW_USER_UNSUPPORTED: this is NOT a backend answer; it is how the mock refuses to put a new customer's data into the demo customer's
 * memory. Nothing is ever changed for the demo customer.
 * THE COMMUNITY IS NOT GATED ANY MORE (Batch 20c, COM-02): its mock state is per customer (communityState.js keys everything by user id), so a registered customer reaches the Community handlers like any signed-in customer: reads are the
 * public community, writes need a profile of their own (409 PROFILE_REQUIRED, then PUT /me/profile), and nothing of theirs is ever put into the demo customer's memory.
 *
 * ASUMSI: the "error" and "slow" scenarios do not apply to what this gate answers (they apply to the real handlers). A fixture user (not made by registering) still gets the demo dataset (A40).
 */
const gated = (resolve) => (info) => (isIsolatedCaller(info.request) ? resolve(info) : undefined);
const noAccount = () => notFound('ACCOUNT_NOT_FOUND', 'The account was not found.');
const unsupported = () => errorResponse({ status: 403, code: 'MOCK_NEW_USER_UNSUPPORTED', message: 'The mock keeps no data of its own for a newly registered customer here.' });
const ALL = ['get', 'post', 'put', 'patch', 'delete'];
const everyMethod = (path, resolve) => ALL.map((method) => http[method](apiPath(path), gated(resolve)));
const writes = (path, resolve, methods = ['post', 'put', 'patch', 'delete']) => methods.map((method) => http[method](apiPath(path), gated(resolve)));

/** What an account-scoped read answers for a customer who registered: their OWN account (a fresh run, from the onboarding state) or 404, never the demo account. */
const accountRead = (part) => gated(({ request, params }) => {
  const accountId = parseId(params.accountId);
  const search = new URL(request.url).searchParams;
  const rawRun = search.get('paperRunId');
  const runId = rawRun === null ? null : parseId(rawRun);
  if (rawRun !== null && runId === null) return validationError([fieldIssue('query', 'paperRunId', 'INVALID_ID', 'paperRunId must be a positive whole number.')]);
  const answer = accountId === null ? null : ownAccountRead(ownerOf(request), accountId, part, { paperRunId: runId, search });
  if (answer === null) return noAccount();
  if (answer.runMissing) return notFound('PAPER_RUN_NOT_FOUND', 'The simulation run was not found.');
  return jsonResponse(answer.body);
});

export const ownershipHandlers = [
  http.get(apiPath('/accounts'), gated(({ request }) => jsonResponse({ data: listOwnAccounts(ownerOf(request)) }))),
  http.get(apiPath('/accounts/:accountId'), accountRead('detail')),
  http.get(apiPath('/accounts/:accountId/cash'), accountRead('cash')),
  http.get(apiPath('/accounts/:accountId/positions'), accountRead('positions')),
  http.get(apiPath('/accounts/:accountId/performance'), accountRead('performance')),
  http.get(apiPath('/accounts/:accountId/documents'), accountRead('documents')),
  ...everyMethod('/accounts/:accountId', noAccount),
  ...everyMethod('/accounts/:accountId/*', noAccount),

  http.get(apiPath('/orders'), gated(({ request }) => {
    const search = new URL(request.url).searchParams;
    const accountId = parseId(search.get('accountId'));
    const runId = search.get('paperRunId') === null ? null : parseId(search.get('paperRunId'));
    const answer = accountId === null ? null : ownAccountRead(ownerOf(request), accountId, 'orders', { paperRunId: runId, search });
    if (answer === null) return noAccount();
    if (answer.runMissing) return notFound('PAPER_RUN_NOT_FOUND', 'The simulation run was not found.');
    const pagination = readPagination(search);
    if (pagination.details) return validationError(pagination.details);
    return jsonResponse({ ...answer.body, page: pagination.page, pageSize: pagination.pageSize });
  })),
  ...writes('/orders', ({ request }) => (ownerOf(request) !== null && listOwnAccounts(ownerOf(request)).length > 0 ? unsupported() : noAccount()), ['post', 'put', 'patch', 'delete']),
  ...everyMethod('/orders/estimate', ({ request }) => (listOwnAccounts(ownerOf(request)).length > 0 ? unsupported() : noAccount())),
  ...everyMethod('/orders/:orderId', () => notFound('ORDER_NOT_FOUND', 'The order was not found.')),
  ...everyMethod('/orders/:orderId/*', () => notFound('ORDER_NOT_FOUND', 'The order was not found.')),
  ...everyMethod('/requests/:key', () => notFound('REQUEST_NOT_FOUND', 'The request was not found.')),

  ...everyMethod('/documents/:documentId', () => notFound('DOCUMENT_NOT_FOUND', 'The document was not found.')),
  ...everyMethod('/documents/:documentId/*', () => notFound('DOCUMENT_NOT_FOUND', 'The document was not found.')),

  http.get(apiPath('/notifications'), gated(({ request }) => {
    const pagination = readPagination(new URL(request.url).searchParams);
    if (pagination.details) return validationError(pagination.details);
    return jsonResponse({ data: [], page: pagination.page, pageSize: pagination.pageSize, total: 0, unreadCount: 0 });
  })),
  http.post(apiPath('/notifications/read-all'), gated(() => jsonResponse({ updated: 0 }))),
  ...writes('/notifications/:notificationId/read', () => notFound('NOTIFICATION_NOT_FOUND', 'The notification was not found.')),

  http.get(apiPath('/watchlists'), gated(() => jsonResponse({ data: [] }))),
  ...writes('/watchlists', unsupported),
  ...everyMethod('/watchlists/:watchlistId', () => notFound('WATCHLIST_NOT_FOUND', 'The watchlist was not found.')),
  ...everyMethod('/watchlists/:watchlistId/*', () => notFound('WATCHLIST_NOT_FOUND', 'The watchlist was not found.')),

  http.get(apiPath('/me/devices'), gated(() => jsonResponse({ data: [] }))),
  ...everyMethod('/me/devices/:deviceId', () => notFound('DEVICE_NOT_FOUND', 'The device was not found.')),
  ...everyMethod('/me/devices/:deviceId/*', () => notFound('DEVICE_NOT_FOUND', 'The device was not found.')),
];
