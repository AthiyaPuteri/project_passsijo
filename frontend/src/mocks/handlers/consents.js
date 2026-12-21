import { http } from 'msw';
import { listConsentsFor, recordConsentFor } from '../consentState.js';
import { apiPath, errorResponse, fieldIssue, jsonResponse, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';
import { ownerOf } from './owner.js';

/**
 * The consents of the customer (OpenAPI tag Me, backend/docs/openapi.yaml and backend/src/modules/consent, read only), per user, in memory (src/mocks/consentState.js):
 *   GET  /api/v1/me/consents   -> { data: [Consent] }: every current policy with the caller's standing
 *   POST /api/v1/me/consents   body { purposeCode, version, action } (strict)
 *        -> 201 Consent (decision added) | 200 Consent (already the caller's decision, nothing added)
 *        | 400 VALIDATION_FAILED or CONSENT_ACTION_NOT_ALLOWED | 404 POLICY_NOT_FOUND | 409 POLICY_VERSION_OUTDATED (details.currentVersion)
 * The one POST is not trading and takes no Idempotency-Key (the contract has none); it is named in src/mocks/architecture.test.js. The scenarios of the domain "settings" apply to both. Like the other business handlers they refuse
 * nobody for a missing token: a caller without a mock session is the demo customer. The policies are synthetic fixtures, not legal text.
 */
const PURPOSES = ['PORTFOLIO_AI', 'ACCOUNT_LINK', 'OPTIONAL_ANALYTICS', 'WONDR_IDENTITY_SHARE', 'WONDR_PORTFOLIO_DISPLAY', 'TERMS_ACCEPTANCE', 'MARKETING_COMMUNICATIONS'];
const ACTIONS = ['GRANT', 'REVOKE', 'ACCEPT', 'DECLINE'];

const bodyOf = async (request) => {
  try {
    return await request.json();
  } catch {
    return null;
  }
};

export const consentHandlers = [
  http.get(
    apiPath('/me/consents'),
    withScenario('settings', ({ request, empty }) => jsonResponse({ data: empty ? [] : listConsentsFor(ownerOf(request)) })),
  ),

  http.post(
    apiPath('/me/consents'),
    withScenario('settings', async ({ request }) => {
      const body = await bodyOf(request);
      const keys = body !== null && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body) : null;
      if (keys === null || keys.length !== 3 || !['purposeCode', 'version', 'action'].every((key) => keys.includes(key))) {
        return validationError([fieldIssue('body', null, 'INVALID_BODY', 'The body is exactly purposeCode, version and action.')]);
      }
      const problems = [];
      if (!PURPOSES.includes(body.purposeCode)) problems.push(fieldIssue('body', 'purposeCode', 'INVALID_VALUE', 'purposeCode is not one of the contract values.'));
      if (!Number.isInteger(body.version) || body.version < 1) problems.push(fieldIssue('body', 'version', 'INVALID_VALUE', 'version must be a positive whole number.'));
      if (!ACTIONS.includes(body.action)) problems.push(fieldIssue('body', 'action', 'INVALID_VALUE', 'action is not one of the contract values.'));
      if (problems.length > 0) return validationError(problems);

      const result = recordConsentFor(ownerOf(request), body);
      if (result.ok) return jsonResponse(result.consent, { status: result.status });
      const message = { POLICY_NOT_FOUND: 'No policy with this purpose.', CONSENT_ACTION_NOT_ALLOWED: 'This action is not allowed for this kind of policy.', POLICY_VERSION_OUTDATED: 'A newer version was published.' }[result.code];
      return errorResponse({ status: result.status, code: result.code, message, details: result.details ?? [] });
    }),
  ),
];
