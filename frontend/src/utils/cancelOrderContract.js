import { isValidId } from './identifiers.js';

/**
 * The request of POST /orders/{orderId}/cancel as the contract states it (Batch 15b). Source: backend/docs/openapi.yaml (read only), path `/api/v1/orders/{orderId}/cancel`: path parameter `orderId` (integer >= 1), header
 * `Idempotency-Key` (UUID, required), an OPTIONAL JSON body `{ expectedVersion }` (`additionalProperties: false`, `expectedVersion` an integer >= 0), answer 200 = the Order. The Batch 15a audit (docs/batches/batch-15-cancellation-reset.md §2)
 * holds the evidence per rule.
 *
 * Two things are kept apart here, on purpose:
 * - the INTENT (`request`): which order, in which account and run, which version the user SAW, and how much of it was filled then. Only `orderId` and `expectedVersion` ever go on the wire; the other fields exist so the answer can be checked
 *   against what the user confirmed (an answer about another account or run, or one that shows fewer fills than before, is not believed);
 * - the WIRE BODY (`cancelBodyOf`): `{ expectedVersion }`, or `{}` when no version is given. It is ALWAYS a JSON object. An ABSENT body is never sent: the OpenAPI marks the body optional but the backend validates it with a strict schema, and
 *   what it does with no body at all was never observed (backend not run; finding CAN-10). `{}` is accepted by that schema, so it is the only "no version" form used.
 *
 * `expectedVersion` is never made up: it is the version the user saw, or it is not sent. This file does not say whether a cancel is wise or allowed (the model does that, and the server decides); it only SHAPES a request.
 * No React, no store, no network, no clock, no key.
 */
export const CANCEL_WIRE_FIELDS = Object.freeze(['expectedVersion']);

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const isWholeNumber = (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/**
 * @param {object} input
 * @param {unknown} input.orderId @param {unknown} input.accountId @param {unknown} input.paperRunId positive whole numbers
 * @param {unknown} [input.expectedVersion] the version of the order the user saw (a whole number from 0), or null/undefined for "no version" (the contract allows it; the flow of this app never offers it)
 * @param {unknown} [input.observedFilledQuantity] the filled quantity the user saw (whole number from 0), or null when it was not known
 * @returns {{ ok: true, request: Readonly<object> } | { ok: false, field: string, reason: string }}
 */
export function buildCancelRequest(input) {
  if (!isPlainObject(input)) return { ok: false, field: 'input', reason: 'NOT_AN_OBJECT' };
  const { orderId, accountId, paperRunId } = input;
  for (const [field, value] of [['orderId', orderId], ['accountId', accountId], ['paperRunId', paperRunId]]) {
    if (!isValidId(value)) return { ok: false, field, reason: 'NOT_A_POSITIVE_ID' };
  }
  const given = (value) => value !== undefined && value !== null;
  let expectedVersion = null;
  if (given(input.expectedVersion)) {
    if (!isWholeNumber(input.expectedVersion)) return { ok: false, field: 'expectedVersion', reason: 'NOT_A_WHOLE_NUMBER' };
    expectedVersion = input.expectedVersion;
  }
  let observedFilledQuantity = null;
  if (given(input.observedFilledQuantity)) {
    if (!isWholeNumber(input.observedFilledQuantity)) return { ok: false, field: 'observedFilledQuantity', reason: 'NOT_A_WHOLE_NUMBER' };
    observedFilledQuantity = input.observedFilledQuantity;
  }
  return { ok: true, request: Object.freeze({ orderId, accountId, paperRunId, expectedVersion, observedFilledQuantity }) };
}

/** Whether a value is exactly a cancel request as buildCancelRequest makes it: these five fields, no other, each of its kind. A service refuses anything else before it sends. */
export function isCancelRequest(value) {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  const fields = ['orderId', 'accountId', 'paperRunId', 'expectedVersion', 'observedFilledQuantity'];
  if (keys.length !== fields.length || !fields.every((field) => keys.includes(field))) return false;
  return isValidId(value.orderId) && isValidId(value.accountId) && isValidId(value.paperRunId)
    && (value.expectedVersion === null || isWholeNumber(value.expectedVersion))
    && (value.observedFilledQuantity === null || isWholeNumber(value.observedFilledQuantity));
}

/** The JSON body that goes on the wire: always an object, with only `expectedVersion` and only when there is one. A new object each time, so nothing can change an intent through it. */
export function cancelBodyOf(request) {
  return request.expectedVersion === null ? {} : { expectedVersion: request.expectedVersion };
}

/** The path of the cancel of an order. The id is a verified whole number, so nothing needs escaping, and it still goes through encodeURIComponent. */
export const cancelPathOf = (orderId) => `/orders/${encodeURIComponent(String(orderId))}/cancel`;

/**
 * The same intent gives the same text, whatever the order of the keys: it tells "the same intent" from "another one" (the server compares the order id and the body in the same spirit). Text only; it is not a hash.
 * Note: payload equality does NOT make two intents the same intent (SUB-15). Two confirmations of the same order and version are two intents with two keys.
 */
export function cancelFingerprintOf(request) {
  return JSON.stringify([['orderId', request.orderId], ['expectedVersion', request.expectedVersion]]);
}
