import { DURATION_MAX, DURATION_MIN, GRANTABLE_SCOPES, MODERATION_ACTIONS, checkReason, normalizeDecision, normalizeRestriction } from '../utils/staffModerationContract.js';
import { isValidId } from '../utils/identifiers.js';

/**
 * The method and path ALLOWLIST of the Staff Moderation write transport (Batch 21e). The list is closed and has THREE entries (OpenAPI Staff Moderation, backend/docs/openapi.yaml, read only; the paths are the OpenAPI's, which differ from
 * the shorter ones of the planning notes):
 *
 *   decide              POST /staff/moderation/revisions/{postRevisionId}/actions     body { action, reason, reportId?, restriction? { scope, durationDays? } }   201 the decision  (400, 401, 403, 404, 409 POST_REMOVED / REVISION_NOT_CURRENT)
 *   grantRestriction    POST /staff/moderation/users/{userId}/restrictions            body { scope, reason, durationDays? }                                    201 the restriction (400, 401, 403, 404 USER_NOT_FOUND, 409 NOT_A_CUSTOMER)
 *   revokeRestriction   POST /staff/moderation/restrictions/{restrictionId}/revoke    body { reason }                                                          201 the restriction (400, 401, 403, 404, 409 ALREADY_REVOKED / RESTRICTION_NOT_ACTIVE)
 *
 * NO Idempotency-Key: the contract has none for any of them, and none is invented. A write is sent ONCE and never replayed. `rejectionStatuses` are the statuses the contract documents: ONLY those mean "the server refused, nothing was done";
 * any other status (a 5xx, a 429) is an answer the contract does not promise, so the outcome is UNCERTAIN, never "failed". `parse(answer, { id, body })` checks that the answer is about what was asked (the revision and the decision, the scope
 * and the reason, the restriction that was revoked); it throws a TypeError when it is not (the transport turns that into an INVALID_RESPONSE with an uncertain outcome). The reason is never put in an error. The reason of a body must already
 * be what the server reads (trimmed): the screen checks it with `checkReason`. The Customer Community write policy and the Staff Ops and Staff Support policies are not widened and nothing allowed there is reachable here.
 * No React, no store, no network.
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasOnly = (value, keys) => Object.keys(value).every((key) => keys.includes(key));
const reasonIsSendable = (reason) => {
  const checked = checkReason(reason);
  return checked.ok && checked.value === reason;
};
const isDuration = (days) => days === null || (Number.isInteger(days) && days >= DURATION_MIN && days <= DURATION_MAX);
const isRestrictionPart = (value) => isObject(value) && hasOnly(value, ['scope', 'durationDays']) && GRANTABLE_SCOPES.includes(value.scope) && (value.durationDays === undefined || isDuration(value.durationDays));

export const isDecisionBody = (body) => {
  if (!isObject(body) || !hasOnly(body, ['action', 'reason', 'reportId', 'restriction'])) return false;
  if (!MODERATION_ACTIONS.includes(body.action) || !reasonIsSendable(body.reason)) return false;
  if (body.reportId !== undefined && !isValidId(body.reportId)) return false;
  return (body.action === 'RESTRICT') === (body.restriction !== undefined) && (body.restriction === undefined || isRestrictionPart(body.restriction));
};
export const isGrantBody = (body) => isObject(body) && hasOnly(body, ['scope', 'reason', 'durationDays']) && GRANTABLE_SCOPES.includes(body.scope) && reasonIsSendable(body.reason) && (body.durationDays === undefined || isDuration(body.durationDays));
export const isRevokeBody = (body) => isObject(body) && Object.keys(body).length === 1 && reasonIsSendable(body.reason);

const DAY_MS = 24 * 60 * 60 * 1000;
/** The length of a new restriction is what was asked: no end for "until revoked", otherwise the days. */
const lengthMatches = (restriction, days) => {
  if (days === undefined || days === null) return restriction.endsAt === null;
  return restriction.endsAt !== null && Math.abs(Date.parse(restriction.endsAt) - Date.parse(restriction.startsAt) - days * DAY_MS) <= 2000;
};
const expected = { HIDE: 'HIDDEN', REMOVE: 'REMOVED' };

export const STAFF_MODERATION_WRITE_OPERATIONS = Object.freeze([
  Object.freeze({
    name: 'decide',
    kind: 'actions',
    validBody: isDecisionBody,
    statuses: Object.freeze([201]),
    rejectionStatuses: Object.freeze([400, 401, 403, 404, 409]),
    parse: (answer, { id, body }) => {
      const decision = normalizeDecision(answer?.data);
      if (decision.postRevisionId !== id || decision.action !== body.action || decision.reason !== body.reason) throw new TypeError('The decision is not the one that was asked.');
      if (body.reportId !== undefined && decision.reportId !== body.reportId) throw new TypeError('The decision names another report.');
      if (expected[body.action] && decision.postStatus !== expected[body.action]) throw new TypeError('The post is not in the state this decision leaves it in.');
      if (body.action === 'RESTRICT') {
        const { restriction } = decision;
        if (!restriction || restriction.scope !== body.restriction.scope || restriction.reason !== body.reason || restriction.sourceActionId !== decision.actionId || !restriction.active || !lengthMatches(restriction, body.restriction.durationDays)) throw new TypeError('The restriction is not the one that was asked.');
      } else if (decision.restriction !== null) throw new TypeError('A decision without RESTRICT grants no restriction.');
      return decision;
    },
  }),
  Object.freeze({
    name: 'grantRestriction',
    kind: 'grant',
    validBody: isGrantBody,
    statuses: Object.freeze([201]),
    rejectionStatuses: Object.freeze([400, 401, 403, 404, 409]),
    parse: (answer, { body }) => {
      const restriction = normalizeRestriction(answer?.data);
      if (restriction.scope !== body.scope || restriction.reason !== body.reason || !restriction.active || restriction.revokedAt !== null || restriction.decidedBy !== 'HUMAN' || !lengthMatches(restriction, body.durationDays)) throw new TypeError('The restriction is not the one that was asked.');
      return restriction;
    },
  }),
  Object.freeze({
    name: 'revokeRestriction',
    kind: 'revoke',
    validBody: isRevokeBody,
    statuses: Object.freeze([201]),
    rejectionStatuses: Object.freeze([400, 401, 403, 404, 409]),
    parse: (answer, { id, body }) => {
      const restriction = normalizeRestriction(answer?.data);
      if (restriction.restrictionId !== id || restriction.active || restriction.revokedAt === null || restriction.revokeReason !== body.reason) throw new TypeError('The restriction that was revoked is not the one that was asked.');
      return restriction;
    },
  }),
]);

const PATHS = Object.freeze([
  { kind: 'actions', pattern: /^\/staff\/moderation\/revisions\/([1-9]\d{0,15})\/actions$/ },
  { kind: 'grant', pattern: /^\/staff\/moderation\/users\/([1-9]\d{0,15})\/restrictions$/ },
  { kind: 'revoke', pattern: /^\/staff\/moderation\/restrictions\/([1-9]\d{0,15})\/revoke$/ },
]);

/** @returns {{ operation: typeof STAFF_MODERATION_WRITE_OPERATIONS[number], id: number } | null} the number is the revision, the user or the restriction of the path */
export function matchStaffModerationOperation(method, path) {
  if (method !== 'POST' || typeof path !== 'string' || path.length > 120) return null;
  for (const { kind, pattern } of PATHS) {
    const match = pattern.exec(path);
    if (match === null) continue;
    const id = Number(match[1]);
    const operation = STAFF_MODERATION_WRITE_OPERATIONS.find((item) => item.kind === kind);
    return operation && isValidId(id) ? { operation, id } : null;
  }
  return null;
}
