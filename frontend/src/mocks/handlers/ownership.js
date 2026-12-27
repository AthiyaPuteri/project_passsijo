import { http } from 'msw';
import { apiPath, fieldIssue, jsonResponse, notFound, paginate, parseId, readPagination, validationError } from '../http.js';
import { listOwnAccounts, ownAccountRead } from '../onboardingState.js';
import { isIsolatedCaller, ownerOf } from './owner.js';

/**
 * The OWNERSHIP GATE of the mock business handlers (Batch 18c, REG-07). It is registered BEFORE the business handlers. For a customer who registered in this page's life (handlers/owner.js) it
 * answers what the backend answers for somebody who owns nothing yet; for every other caller it does nothing (the resolver returns nothing, so MSW goes on to the real handler).
 *
 * A newly registered customer has no paper account until an application is approved (Batch 18d). Before that:
 *   GET /accounts                                        -> { data: [] }
 *   /accounts/{id} and everything under it (runs, cash, positions, performance, documents, statements)  -> 404 ACCOUNT_NOT_FOUND
 * After an application opened an account FOR THIS CUSTOMER (src/mocks/onboardingState.js), the customer OWNS it and only it: GET /accounts lists it, and its detail, cash, positions, performance and documents answer from that
 * state (the starting cash, what the customer moved in and out, and what their open BUY orders hold). Any other account id (the demo customer's, another customer's, an unknown one) stays 404.
 *   /documents/{id}...                                   -> 404 DOCUMENT_NOT_FOUND
 *   GET /notifications -> an empty page;  read-all -> { updated: 0 };  /notifications/{id}/read -> 404 NOTIFICATION_NOT_FOUND
 *   GET /me/devices -> { data: [] };  /me/devices/{id}... -> 404 DEVICE_NOT_FOUND
 *
 * What keeps its state per customer is not gated; the real handler answers, and nothing a new customer does ever reaches the demo customer's memory:
 * THE COMMUNITY (Batch 20c, COM-02): communityState.js keys everything by user id: reads are the public community, writes need a profile of their own (409 PROFILE_REQUIRED, then PUT /me/profile).
 * TRADING (since 2026-12-22): the orders and their stored outcomes (handlers/orders.js), /accounts/{id}/transfers (handlers/transfers.js) and POST /accounts/{id}/runs (handlers/accounts.js) ask handlers/tradingScope.js whose accounts
 * the caller owns. Before an account is opened that is none (404 ACCOUNT_NOT_FOUND, ORDER_NOT_FOUND, REQUEST_NOT_FOUND); after it, the customer's own account only.
 * THE WATCHLISTS (since 2026-12-22): watchlistState.js keeps them per customer; a new customer starts with none.
 *
 * ASUMSI: the "error" and "slow" scenarios do not apply to what this gate answers (they apply to the real handlers). A fixture user (not made by registering) still gets the demo dataset (A40).
 */
const gated = (resolve) => (info) => (isIsolatedCaller(info.request) ? resolve(info) : undefined);
const noAccount = () => notFound('ACCOUNT_NOT_FOUND', 'The account was not found.');
const ALL = ['get', 'post', 'put', 'patch', 'delete'];
const everyMethod = (path, resolve) => ALL.map((method) => http[method](apiPath(path), gated(resolve)));
const writes = (path, resolve, methods = ['post', 'put', 'patch', 'delete']) => methods.map((method) => http[method](apiPath(path), gated(resolve)));

/** What an account-scoped read answers for a customer who registered: their OWN account (from the onboarding state) or 404, never the demo account. */
const accountRead = (part) => gated(({ request, params }) => {
  const accountId = parseId(params.accountId);
  const search = new URL(request.url).searchParams;
  const rawRun = search.get('paperRunId');
  const runId = rawRun === null ? null : parseId(rawRun);
  if (rawRun !== null && runId === null) return validationError([fieldIssue('query', 'paperRunId', 'INVALID_ID', 'paperRunId must be a positive whole number.')]);
  const answer = accountId === null ? null : ownAccountRead(ownerOf(request), accountId, part, { paperRunId: runId, search });
  if (answer === null) return noAccount();
  if (answer.runMissing) return notFound('PAPER_RUN_NOT_FOUND', 'The simulation run was not found.');
  if (answer.lines) {
    const pagination = readPagination(search);
    return pagination.details ? validationError(pagination.details) : jsonResponse({ ...paginate(answer.lines, pagination), paperRunId: answer.paperRunId });
  }
  return jsonResponse(answer.body);
});

export const ownershipHandlers = [
  http.get(apiPath('/accounts'), gated(({ request }) => jsonResponse({ data: listOwnAccounts(ownerOf(request)) }))),
  http.get(apiPath('/accounts/:accountId'), accountRead('detail')),
  http.get(apiPath('/accounts/:accountId/cash'), accountRead('cash')),
  http.get(apiPath('/accounts/:accountId/cash/activity'), accountRead('activity')),
  http.get(apiPath('/accounts/:accountId/positions'), accountRead('positions')),
  http.get(apiPath('/accounts/:accountId/performance'), accountRead('performance')),
  http.get(apiPath('/accounts/:accountId/documents'), accountRead('documents')),
  ...everyMethod('/accounts/:accountId', noAccount),
  // Every other read under an account. Not the transfers, and no write: their own handlers ask whose account it is.
  http.get(apiPath('/accounts/:accountId/*'), gated(({ request }) => (new URL(request.url).pathname.endsWith('/transfers') ? undefined : noAccount()))),

  ...everyMethod('/documents/:documentId', () => notFound('DOCUMENT_NOT_FOUND', 'The document was not found.')),
  ...everyMethod('/documents/:documentId/*', () => notFound('DOCUMENT_NOT_FOUND', 'The document was not found.')),

  http.get(apiPath('/notifications'), gated(({ request }) => {
    const pagination = readPagination(new URL(request.url).searchParams);
    if (pagination.details) return validationError(pagination.details);
    return jsonResponse({ data: [], page: pagination.page, pageSize: pagination.pageSize, total: 0, unreadCount: 0 });
  })),
  http.post(apiPath('/notifications/read-all'), gated(() => jsonResponse({ updated: 0 }))),
  ...writes('/notifications/:notificationId/read', () => notFound('NOTIFICATION_NOT_FOUND', 'The notification was not found.')),

  http.get(apiPath('/me/devices'), gated(() => jsonResponse({ data: [] }))),
  ...everyMethod('/me/devices/:deviceId', () => notFound('DEVICE_NOT_FOUND', 'The device was not found.')),
  ...everyMethod('/me/devices/:deviceId/*', () => notFound('DEVICE_NOT_FOUND', 'The device was not found.')),
];
