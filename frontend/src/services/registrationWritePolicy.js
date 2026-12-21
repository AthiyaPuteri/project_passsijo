import { isRegistrationBody, normalizeRegisteredUser } from '../utils/registerContract.js';

/**
 * The method and path ALLOWLIST of the registration transport (Batch 18b, decision D-07). The list has ONE entry and is closed:
 *
 *   register   POST /auth/register   body { username, password, email }   201 User   (400, 409 USERNAME_TAKEN | EMAIL_TAKEN, 429)
 *
 * Source: backend/docs/openapi.yaml (read only). The request is PUBLIC (no token), has no Idempotency-Key and is NOT idempotent: sending it
 * twice can create the account once and answer 409 the second time. That is why nothing here, or in the transport, ever sends it again.
 *
 * Everything else is refused and nothing is sent: /auth/login, /auth/login/verify, /auth/refresh, /auth/logout, /orders, /applications,
 * /me/consents, /risk-assessments, any other path, any other method. A new operation is a new, reviewed line here and a test.
 *
 * No React, no store, no network.
 */

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export const REGISTRATION_OPERATIONS = Object.freeze([
  Object.freeze({
    name: 'register',
    method: 'POST',
    path: '/auth/register',
    validBody: isRegistrationBody,
    statuses: Object.freeze([201]),
    /** The answer must be a User about what was asked. A TypeError makes the transport answer INVALID_RESPONSE with an uncertain outcome. */
    parse: (answer, { body }) => {
      if (!isObject(answer?.data)) throw new TypeError('The answer is not a User.');
      return normalizeRegisteredUser(answer.data, body);
    },
  }),
]);

/** @returns {typeof REGISTRATION_OPERATIONS[number] | null} */
export function matchRegistrationOperation(method, path) {
  if (typeof method !== 'string' || typeof path !== 'string') return null;
  return REGISTRATION_OPERATIONS.find((operation) => operation.method === method && operation.path === path) ?? null;
}
