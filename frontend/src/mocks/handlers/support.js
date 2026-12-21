import { http } from 'msw';
import { authClock, findMockUserById } from '../auth/index.js';
import { HttpResponse } from 'msw';
import { apiPath, errorResponse, fieldIssue, jsonResponse, notFound, parseId, readPagination, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';
import { addCustomerMessage, countOpenSupportCases, findSupportCase, isSupportResponseLost, listSupportCases, MAX_OPEN_CASES_MOCK, openSupportCase } from '../supportState.js';
import { authenticateBearer } from './bearer.js';

/**
 * The customer Support, READ side (Batch 19b; OpenAPI Support, backend/docs/openapi.yaml read only, and backend/src/modules/support, read only):
 *   GET /api/v1/support/cases[?page&pageSize]   -> { data: [SupportCase without messages], page, pageSize, total }, newest first
 *   GET /api/v1/support/cases/{caseId}           -> 200 SupportCase with its messages | 404 CASE_NOT_FOUND (also for the case of another customer)
 *   POST /api/v1/support/cases                   body { subject 5..400, category, message 1..4000 [, orderId, paperTransferId] } -> 201 SupportCase | 400 | 403 CUSTOMERS_ONLY | 404 ORDER_NOT_FOUND / TRANSFER_NOT_FOUND | 409 TOO_MANY_OPEN_CASES (Batch 19c)
 *   POST /api/v1/support/cases/{caseId}/messages body { body 1..4000 } -> 201 SupportCase with its messages | 400 | 404 CASE_NOT_FOUND | 409 CASE_CLOSED (Batch 19c)
 * These are the ONLY two non-GET handlers of this file. No Idempotency-Key is read (the contract has none). The mock owns no orders or transfers, so a body that names one is 404 (the real server checks the customer's own).
 *
 * FAIL-CLOSED, by the order of the backend's `authenticate` then the service: no Bearer token 401 AUTH_REQUIRED; a token the mock never issued 401 TOKEN_INVALID; an expired one 401 TOKEN_EXPIRED; an ended session 401 SESSION_ENDED (the
 * checks of handlers/bearer.js); then the query or the id is validated (400 VALIDATION_FAILED); then a caller whose role is not CUSTOMER gets 403 CUSTOMERS_ONLY; then the cases of THAT caller only (supportState.js). This does NOT use the
 * permissive fallback of the other business handlers (ASUMSI A40: no token, a token the mock never issued, or a fixture user would get the demo data there): here none of them can reach a case.
 *
 * ASUMSI: the "issue" names of a 400, the texts of the messages and which cases exist are invented, as everywhere in this mock layer. The real server may differ. The scenario domain is "support"; an "empty" scenario answers an empty list
 * and "not found" for a case.
 */
const customerOnly = () => errorResponse({ status: 403, code: 'CUSTOMERS_ONLY', message: 'Support cases are opened by customers. Staff use the staff support tools.' });

/** Authenticates, then runs `answer(userId)`; the role is checked only after the validation, as in the backend. */
function asCustomer(request, validate, answer) {
  const auth = authenticateBearer(request);
  if (auth.response) return auth.response;
  const invalid = validate();
  if (invalid) return invalid;
  if (findMockUserById(auth.userId)?.role !== 'CUSTOMER') return customerOnly();
  return answer(auth.userId);
}

export const supportHandlers = [
  http.get(
    apiPath('/support/cases'),
    withScenario('support', ({ request, empty }) => {
      const pagination = readPagination(new URL(request.url).searchParams);
      return asCustomer(
        request,
        () => (pagination.details ? validationError(pagination.details) : null),
        (userId) => jsonResponse(empty ? { data: [], page: pagination.page, pageSize: pagination.pageSize, total: 0 } : listSupportCases(userId, pagination)),
      );
    }),
  ),

  http.get(
    apiPath('/support/cases/:caseId'),
    withScenario('support', ({ request, params, empty }) => {
      const caseId = parseId(params.caseId);
      return asCustomer(
        request,
        () => (caseId === null ? validationError([fieldIssue('params', 'caseId', 'INVALID_ID', 'caseId must be a positive whole number.')]) : null),
        (userId) => {
          const found = empty ? null : findSupportCase(userId, caseId);
          return found ? jsonResponse(found) : notFound('CASE_NOT_FOUND', 'Support case not found.');
        },
      );
    }),
  ),

  http.post(
    apiPath('/support/cases'),
    withScenario('support', async ({ request }) => {
      const auth = authenticateBearer(request);
      if (auth.response) return auth.response;
      const parsed = await readBody(request);
      const invalid = parsed.invalid ?? checkOpenBody(parsed.body);
      if (invalid) return invalid;
      if (findMockUserById(auth.userId)?.role !== 'CUSTOMER') return customerOnly();
      if (countOpenSupportCases(auth.userId) >= MAX_OPEN_CASES_MOCK) {
        return errorResponse({ status: 409, code: 'TOO_MANY_OPEN_CASES', message: `You can have at most ${MAX_OPEN_CASES_MOCK} open cases. Wait for an answer or add to an open case.`, details: { limit: MAX_OPEN_CASES_MOCK } });
      }
      if (parsed.body.orderId !== undefined) return notFound('ORDER_NOT_FOUND', 'Order not found.');
      if (parsed.body.paperTransferId !== undefined) return notFound('TRANSFER_NOT_FOUND', 'Transfer not found.');
      const created = openSupportCase(auth.userId, parsed.body, authClock.nowIso());
      if (isSupportResponseLost()) return HttpResponse.error();
      return jsonResponse(created, { status: 201, headers: { Location: `/api/v1/support/cases/${created.caseId}` } });
    }),
  ),

  http.post(
    apiPath('/support/cases/:caseId/messages'),
    withScenario('support', async ({ request, params }) => {
      const auth = authenticateBearer(request);
      if (auth.response) return auth.response;
      const caseId = parseId(params.caseId);
      const parsed = await readBody(request);
      const invalid = caseId === null
        ? validationError([fieldIssue('params', 'caseId', 'INVALID_ID', 'caseId must be a positive whole number.')])
        : parsed.invalid ?? checkReplyBody(parsed.body);
      if (invalid) return invalid;
      if (findMockUserById(auth.userId)?.role !== 'CUSTOMER') return customerOnly();
      const found = findSupportCase(auth.userId, caseId);
      if (!found) return notFound('CASE_NOT_FOUND', 'Support case not found.');
      if (found.status !== 'OPEN' && found.status !== 'ASSIGNED') return errorResponse({ status: 409, code: 'CASE_CLOSED', message: 'This case is resolved. Please open a new case.', details: { status: found.status } });
      const updated = addCustomerMessage(auth.userId, caseId, parsed.body.body, authClock.nowIso());
      if (isSupportResponseLost()) return HttpResponse.error();
      return jsonResponse(updated, { status: 201 });
    }),
  ),
];

// ---------------------------------------------------------------------------------------------- bodies
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const CATEGORIES = ['ACCOUNT', 'TRADING', 'FUNDING', 'TECHNICAL', 'AI', 'COMMUNITY', 'OTHER'];
const issue = (field, code, message) => fieldIssue('body', field, code, message);

async function readBody(request) {
  try {
    return { body: await request.json() };
  } catch {
    return { body: undefined, invalid: validationError([issue('body', 'INVALID_JSON', 'Send the request body as JSON.')]) };
  }
}

/** ASUMSI: the mock counts characters only; the real server also counts bytes and cleans the text first. */
function textIssues(body, field, { min, max }) {
  const value = body[field];
  if (typeof value !== 'string') return [issue(field, 'INVALID_TYPE', `${field} must be text.`)];
  const length = [...value.trim()].length;
  if (length < min) return [issue(field, 'TOO_SMALL', `At least ${min} characters.`)];
  if (length > max) return [issue(field, 'TOO_BIG', `At most ${max} characters.`)];
  return [];
}

function strictIssues(body, allowed) {
  if (!isObject(body)) return [issue('body', 'INVALID_TYPE', 'The body must be an object.')];
  return Object.keys(body).filter((key) => !allowed.includes(key)).map((key) => issue(key, `UNKNOWN_FIELD:${key}`, 'This field is not accepted.'));
}

function checkOpenBody(body) {
  const details = strictIssues(body, ['subject', 'category', 'message', 'orderId', 'paperTransferId']);
  if (details.length === 0) {
    details.push(...textIssues(body, 'subject', { min: 5, max: 400 }), ...textIssues(body, 'message', { min: 1, max: 4000 }));
    if (!CATEGORIES.includes(body.category)) details.push(issue('category', 'INVALID_VALUE', `category must be one of ${CATEGORIES.join(', ')}.`));
    for (const field of ['orderId', 'paperTransferId']) if (body[field] !== undefined && parseId(String(body[field])) === null) details.push(issue(field, 'INVALID_ID', `${field} must be a positive whole number.`));
  }
  return details.length > 0 ? validationError(details) : null;
}

function checkReplyBody(body) {
  const details = strictIssues(body, ['body']);
  if (details.length === 0) details.push(...textIssues(body, 'body', { min: 1, max: 4000 }));
  return details.length > 0 ? validationError(details) : null;
}
