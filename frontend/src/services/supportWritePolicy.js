import { isValidId } from '../utils/identifiers.js';
import { isOpenCaseBody, isReplyBody, normalizeSupportCase } from '../utils/supportContract.js';

/**
 * The method and path ALLOWLIST of the Support write transport (Batch 19c, decision D-S8). The list is closed and has TWO entries (OpenAPI Support, backend/docs/openapi.yaml, read only):
 *
 *   openCase    POST /support/cases                       body { subject, category, message }     201 SupportCase     (400, 401, 403 CUSTOMERS_ONLY, 404, 409 TOO_MANY_OPEN_CASES)
 *   replyCase   POST /support/cases/{caseId}/messages     body { body }                           201 SupportCase with its messages     (400, 401, 403, 404 CASE_NOT_FOUND, 409 CASE_CLOSED)
 *
 * NO Idempotency-Key: the contract has none for Support, and none is invented (the enum of GET /requests/{key} has no Support operation). A write is sent ONCE (`replay: 'never'`); a lost or unreadable answer is never answered by sending again:
 * the caller reads and tells the customer honestly that it can not be sure (decision D-S3). Optional `orderId` and `paperTransferId` are NOT in the body of 19c (D-S5), attachments and the staff routes do not exist here, and a
 * new operation or a wider body is a new, reviewed line and a test. Nothing of the other write policies (17a, order, community, registration, onboarding) is widened or reachable here.
 *
 * `uncertainOn5xx`: the contract documents only 400, 401, 403, 404 and 409 (and 201), so ANY 5xx is an answer it does not promise: the server may have saved the case or the message before it failed.
 * `parse(answer, input)` checks that the answer is about what was asked; it throws a TypeError when it is not (the transport turns that into an INVALID_RESPONSE with an uncertain outcome). The check of an answer to "open"
 * is of what the server decides (the case is a new OPEN one of the category asked for, with no order or transfer, and it has a case number); the text of the subject is not compared (the server cleans it).
 * No React, no store, no network.
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const CASE_NUMBER = /^SUP-\d{8}-[A-Z0-9]{6}$/;
const REPLY_PATH = /^\/support\/cases\/([1-9]\d{0,15})\/messages$/;

export const SUPPORT_WRITE_OPERATIONS = Object.freeze([
  Object.freeze({
    name: 'openCase',
    method: 'POST',
    path: '/support/cases',
    uncertainOn5xx: true,
    validBody: isOpenCaseBody,
    statuses: Object.freeze([201]),
    parse: (answer, { body }) => {
      if (!isObject(answer?.data)) throw new TypeError('The answer is not a SupportCase.');
      const created = normalizeSupportCase(answer.data);
      if (!CASE_NUMBER.test(created.caseNumber)) throw new TypeError('The case number is not one the server makes.');
      if (created.category !== body.category) throw new TypeError('The answer is about another topic.');
      if (created.status !== 'OPEN' || created.orderId !== null || created.paperTransferId !== null) throw new TypeError('A case that was just opened is OPEN and has no order or transfer.');
      return created;
    },
  }),
  Object.freeze({
    name: 'replyCase',
    method: 'POST',
    pattern: REPLY_PATH,
    uncertainOn5xx: true,
    validBody: isReplyBody,
    statuses: Object.freeze([201]),
    parse: (answer, { caseId }) => {
      if (!isObject(answer?.data)) throw new TypeError('The answer is not a SupportCase.');
      const updated = normalizeSupportCase(answer.data, { withMessages: true });
      if (updated.caseId !== caseId) throw new TypeError('The answer is about another case.');
      if (updated.messages.length === 0) throw new TypeError('A case that was written on has messages.');
      return updated;
    },
  }),
]);

/** @returns {{ operation: typeof SUPPORT_WRITE_OPERATIONS[number], caseId: number | null } | null} */
export function matchSupportOperation(method, path) {
  if (typeof method !== 'string' || typeof path !== 'string' || method !== 'POST') return null;
  for (const operation of SUPPORT_WRITE_OPERATIONS) {
    if (operation.path !== undefined) {
      if (operation.path === path) return { operation, caseId: null };
      continue;
    }
    const match = operation.pattern.exec(path);
    if (match !== null && isValidId(Number(match[1]))) return { operation, caseId: Number(match[1]) };
  }
  return null;
}
