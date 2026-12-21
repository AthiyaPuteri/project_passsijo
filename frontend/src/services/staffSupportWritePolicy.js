import { VISIBILITIES, checkMessageText, checkResolutionNote, normalizeStaffCaseDetail } from '../utils/staffSupportContract.js';
import { isValidId } from '../utils/identifiers.js';

/**
 * The method and path ALLOWLIST of the Staff Support write transport (Batch 21d). The list is closed and has THREE entries (OpenAPI Staff Support, backend/docs/openapi.yaml, read only):
 *
 *   assignCase    POST /staff/support/cases/{caseId}/assign      no body                                 200 StaffSupportCase  (400, 401, 403, 404, 409 CASE_NOT_ASSIGNABLE)
 *   postMessage   POST /staff/support/cases/{caseId}/messages    body { body 1..4000, visibility }       201 StaffSupportCase  (400, 401, 403, 404, 409 CASE_NOT_ASSIGNED_TO_YOU)
 *   resolveCase   POST /staff/support/cases/{caseId}/resolve     body { note 10..4000 }                  200 StaffSupportCase  (400, 401, 403, 404, 409 CASE_NOT_ASSIGNED_TO_YOU)
 *
 * NO Idempotency-Key: the contract has none for any of them, and none is invented. A write is sent ONCE and never replayed. `rejectionStatuses` are the statuses the contract documents: ONLY those mean "the server refused, nothing was
 * done"; any other status (a 5xx, a 429) is an answer the contract does not promise, so the outcome is UNCERTAIN, never "failed". `parse(answer, input)` checks that the answer is about what was asked (the case, its new status, and for a
 * message the message that was written, with the visibility that was asked); it throws a TypeError when it is not (the transport turns that into an INVALID_RESPONSE with an uncertain outcome). The text of a message is never put in an error.
 * The body of a message must already be what the server reads (cleaned): the screen checks it with `checkMessageText`. The Customer Support write policy (supportWritePolicy.js) is not widened and nothing allowed there is reachable here.
 * No React, no store, no network.
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const PATH = /^\/staff\/support\/cases\/([1-9]\d{0,15})\/(assign|messages|resolve)$/;

export const isPostMessageBody = (body) => {
  if (!isObject(body) || Object.keys(body).length !== 2 || !VISIBILITIES.includes(body.visibility)) return false;
  const checked = checkMessageText(body.body);
  return checked.ok && checked.value === body.body;
};
export const isResolveBody = (body) => {
  if (!isObject(body) || Object.keys(body).length !== 1) return false;
  const checked = checkResolutionNote(body.note);
  return checked.ok && checked.value === body.note;
};

const lastMessage = (supportCase) => supportCase.messages.at(-1);

export const STAFF_SUPPORT_WRITE_OPERATIONS = Object.freeze([
  Object.freeze({
    name: 'assignCase',
    action: 'assign',
    validBody: (body) => body === undefined,
    statuses: Object.freeze([200]),
    rejectionStatuses: Object.freeze([400, 401, 403, 404, 409]),
    parse: (answer, { caseId }) => {
      const supportCase = normalizeStaffCaseDetail(answer?.data, caseId);
      if (supportCase.status !== 'ASSIGNED' || supportCase.assignedTo === null) throw new TypeError('A case that was taken is ASSIGNED and has an agent.');
      return supportCase;
    },
  }),
  Object.freeze({
    name: 'postMessage',
    action: 'messages',
    validBody: isPostMessageBody,
    statuses: Object.freeze([201]),
    rejectionStatuses: Object.freeze([400, 401, 403, 404, 409]),
    parse: (answer, { caseId, body }) => {
      const supportCase = normalizeStaffCaseDetail(answer?.data, caseId);
      const written = lastMessage(supportCase);
      if (supportCase.status !== 'ASSIGNED' || !written || written.authorType !== 'STAFF' || written.visibility !== body.visibility || written.body !== body.body) throw new TypeError('The newest message is not the one that was written.');
      return supportCase;
    },
  }),
  Object.freeze({
    name: 'resolveCase',
    action: 'resolve',
    validBody: isResolveBody,
    statuses: Object.freeze([200]),
    rejectionStatuses: Object.freeze([400, 401, 403, 404, 409]),
    parse: (answer, { caseId, body }) => {
      const supportCase = normalizeStaffCaseDetail(answer?.data, caseId);
      const written = lastMessage(supportCase);
      if (supportCase.status !== 'RESOLVED' || supportCase.resolvedAt === null || !written || written.authorType !== 'STAFF' || written.visibility !== 'CUSTOMER' || written.body !== body.note) throw new TypeError('The case was not resolved with the note that was written.');
      return supportCase;
    },
  }),
]);

/** @returns {{ operation: typeof STAFF_SUPPORT_WRITE_OPERATIONS[number], caseId: number } | null} */
export function matchStaffSupportOperation(method, path) {
  if (method !== 'POST' || typeof path !== 'string' || path.length > 120) return null;
  const match = PATH.exec(path);
  if (match === null) return null;
  const caseId = Number(match[1]);
  const operation = STAFF_SUPPORT_WRITE_OPERATIONS.find((item) => item.action === match[2]);
  return operation && isValidId(caseId) ? { operation, caseId } : null;
}
