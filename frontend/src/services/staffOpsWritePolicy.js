import { SERVICE_ACTIONS, checkReason, isOffsetDateTime, isServiceCode, normalizeChangedControl, normalizeReplayedEvent } from '../utils/staffOpsContract.js';
import { isValidId } from '../utils/identifiers.js';

/**
 * The method and path ALLOWLIST of the Staff Ops write transport (Batch 21c). The list is closed and has TWO entries (OpenAPI Staff, backend/docs/openapi.yaml, read only):
 *
 *   changeServiceControl   PUT  /staff/ops/service-controls/{serviceCode}     body { action, reason, expiresAt? }   200 ServiceControl     (400, 401, 403)
 *   replayOutboxEvent      POST /staff/ops/outbox/{outboxEventId}/replay      body { reason }                       200 OutboxEvent (RETRY) (400, 401, 403, 404 OUTBOX_EVENT_NOT_FOUND, 409 OUTBOX_EVENT_NOT_DEAD)
 *
 * NO Idempotency-Key: the contract has none for either operation, and none is invented. A write is sent ONCE and never replayed. `rejectionStatuses` are the statuses the contract documents for the operation: ONLY those are
 * read as "the server refused, nothing was done". Any other status (a 5xx, a 429, a 404 on a PUT) is an answer the contract does not promise, so the outcome is UNCERTAIN, never "failed".
 * `parse(answer, input)` checks that the answer is about what was asked; it throws a TypeError when it is not (the transport turns that into an INVALID_RESPONSE with an uncertain outcome).
 * A new operation or a wider body is a new, reviewed line and a test. Nothing of the customer write policies is widened or reachable here. No React, no store, no network.
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const SERVICE_PATH = /^\/staff\/ops\/service-controls\/([A-Z_]{1,40})$/;
const REPLAY_PATH = /^\/staff\/ops\/outbox\/([1-9]\d{0,15})\/replay$/;

/** The body of a PUT: exactly action and reason, and expiresAt only for DISABLE (the reason as the server reads it: already trimmed). */
export function isServiceChangeBody(body) {
  if (!isObject(body)) return false;
  const keys = Object.keys(body);
  if (keys.some((key) => !['action', 'reason', 'expiresAt'].includes(key))) return false;
  if (!SERVICE_ACTIONS.includes(body.action)) return false;
  const reason = checkReason(body.reason);
  if (!reason.ok || reason.value !== body.reason) return false;
  if (Object.hasOwn(body, 'expiresAt') && (body.action !== 'DISABLE' || !isOffsetDateTime(body.expiresAt))) return false;
  return true;
}

export function isReplayBody(body) {
  if (!isObject(body) || Object.keys(body).length !== 1) return false;
  const reason = checkReason(body.reason);
  return reason.ok && reason.value === body.reason;
}

export const STAFF_OPS_WRITE_OPERATIONS = Object.freeze([
  Object.freeze({
    name: 'changeServiceControl',
    method: 'PUT',
    pattern: SERVICE_PATH,
    validParam: isServiceCode,
    validBody: isServiceChangeBody,
    statuses: Object.freeze([200]),
    rejectionStatuses: Object.freeze([400, 401, 403]),
    parse: (answer, { param, body }) => {
      if (!isObject(answer?.data)) throw new TypeError('The answer is not a ServiceControl.');
      const control = normalizeChangedControl(answer.data, param);
      const change = control.lastChange;
      if (change === null || change.action !== body.action || change.reason !== body.reason) throw new TypeError('The answer is not the change that was asked for.');
      if (body.action === 'ENABLE' && control.enabled !== true) throw new TypeError('A service that was switched on is on.');
      if (body.action === 'DISABLE' && control.enabled !== false) throw new TypeError('A service that was switched off is off.');
      return control;
    },
  }),
  Object.freeze({
    name: 'replayOutboxEvent',
    method: 'POST',
    pattern: REPLAY_PATH,
    validParam: (value) => isValidId(value),
    validBody: isReplayBody,
    statuses: Object.freeze([200]),
    rejectionStatuses: Object.freeze([400, 401, 403, 404, 409]),
    parse: (answer, { param }) => {
      if (!isObject(answer?.data)) throw new TypeError('The answer is not an OutboxEvent.');
      const event = normalizeReplayedEvent(answer.data, param);
      if (event.status !== 'RETRY') throw new TypeError('A replayed event is RETRY.');
      return event;
    },
  }),
]);

/** @returns {{ operation: typeof STAFF_OPS_WRITE_OPERATIONS[number], param: string | number } | null} */
export function matchStaffOpsOperation(method, path) {
  if (typeof method !== 'string' || typeof path !== 'string' || path.length > 120) return null;
  for (const operation of STAFF_OPS_WRITE_OPERATIONS) {
    if (operation.method !== method) continue;
    const match = operation.pattern.exec(path);
    if (match === null) continue;
    const param = operation.name === 'replayOutboxEvent' ? Number(match[1]) : match[1];
    if (operation.validParam(param)) return { operation, param };
  }
  return null;
}
