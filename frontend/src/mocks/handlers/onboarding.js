import { HttpResponse, http } from 'msw';
import { findMockUserById } from '../auth/index.js';
import { apiPath, errorResponse, fieldIssue, jsonResponse, nextRequestId, notFound, parseId, validationError } from '../http.js';
import { getApplicationFor, listApplicationsFor, listAssessmentsFor, questionnaireView, recordAssessmentFor, submitApplicationFor } from '../onboardingState.js';
import { withScenario } from '../scenarios.js';
import { ownerOf } from './owner.js';

/**
 * The onboarding of the customer (OpenAPI tag Onboarding, backend/docs/openapi.yaml and backend/src/modules/onboarding, read only; Batch 18d), per user, in memory (src/mocks/onboardingState.js):
 *   GET  /api/v1/risk-questionnaire      -> the questions and options (no points)
 *   GET  /api/v1/risk-assessments        -> { data: [RiskAssessment] } newest first
 *   POST /api/v1/risk-assessments        body { questionnaireVersion, answers } (strict) -> 201 new | 200 the same answers are my current result | 400 VALIDATION_FAILED (MISSING, UNKNOWN_QUESTION, UNKNOWN_OPTION) | 403 CUSTOMERS_ONLY | 409 QUESTIONNAIRE_OUTDATED (details.currentVersion)
 *   GET  /api/v1/applications            -> { data: [Application] } newest first
 *   GET  /api/v1/applications/{id}       -> Application + events | 404 APPLICATION_NOT_FOUND (also for another customer's)
 *   POST /api/v1/applications            header Idempotency-Key (required), body {} or { accountLabel } -> 201 Application + account | 400 | 403 CUSTOMERS_ONLY, TERMS_NOT_ACCEPTED, RISK_PROFILE_REQUIRED, RISK_PROFILE_EXPIRED | 409 ACCOUNT_ALREADY_EXISTS, IDEMPOTENCY_KEY_REUSED
 * The two POSTs are onboarding writes, not trading, and are named in src/mocks/architecture.test.js. The scenarios of the domain "accounts" apply to all of them (an error scenario refuses the write; nothing changes). Like the other business
 * handlers they refuse nobody for a missing token: a caller without a mock session is the demo customer. ASUMSI: the "issue" names of a 400 are invented, as everywhere in this mock layer; an application is approved at once (as the backend does).
 */
const bodyOf = async (request) => {
  try {
    return await request.json();
  } catch {
    return null;
  }
};
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const customersOnly = (userId) => (userId === null ? null : findMockUserById(userId)?.role === 'CUSTOMER' ? null : errorResponse({ status: 403, code: 'CUSTOMERS_ONLY', message: 'Only customers can do this.' }));

export const onboardingHandlers = [
  http.get(apiPath('/risk-questionnaire'), withScenario('accounts', () => jsonResponse(questionnaireView()))),

  http.get(apiPath('/risk-assessments'), withScenario('accounts', ({ request, empty }) => jsonResponse({ data: empty ? [] : listAssessmentsFor(ownerOf(request)) }))),

  http.post(
    apiPath('/risk-assessments'),
    withScenario('accounts', async ({ request }) => {
      const userId = ownerOf(request);
      const refused = customersOnly(userId);
      if (refused) return refused;
      const body = await bodyOf(request);
      const keys = isObject(body) ? Object.keys(body) : null;
      if (keys === null || keys.length !== 2 || !keys.includes('questionnaireVersion') || !keys.includes('answers')) {
        return validationError([fieldIssue('body', null, 'INVALID_BODY', 'The body is exactly questionnaireVersion and answers.')]);
      }
      const problems = [];
      if (typeof body.questionnaireVersion !== 'string' || body.questionnaireVersion === '' || body.questionnaireVersion.length > 30) problems.push(fieldIssue('body', 'questionnaireVersion', 'INVALID_VALUE', 'questionnaireVersion is a text of 1 to 30 characters.'));
      if (!isObject(body.answers) || Object.values(body.answers).some((value) => typeof value !== 'string' || !/^[A-Z]$/.test(value))) problems.push(fieldIssue('body', 'answers', 'INVALID_VALUE', 'answers maps question ids to one option code.'));
      if (problems.length > 0) return validationError(problems);
      const result = recordAssessmentFor(userId, body);
      if (result.ok) return jsonResponse(result.assessment, { status: result.status });
      if (result.status === 409) return errorResponse({ status: 409, code: result.code, message: 'The questionnaire has changed.', details: result.details });
      return validationError(result.problems.map((problem) => fieldIssue('body', problem.field, problem.issue, 'Choose one of the listed options.')));
    }),
  ),

  http.get(apiPath('/applications'), withScenario('accounts', ({ request, empty }) => jsonResponse({ data: empty ? [] : listApplicationsFor(ownerOf(request)) }))),

  http.get(
    apiPath('/applications/:applicationId'),
    withScenario('accounts', ({ request, params }) => {
      const applicationId = parseId(params.applicationId);
      if (applicationId === null) return validationError([fieldIssue('params', 'applicationId', 'INVALID_ID', 'applicationId must be a positive whole number.')]);
      const found = getApplicationFor(ownerOf(request), applicationId);
      return found ? jsonResponse(found) : notFound('APPLICATION_NOT_FOUND', 'The application was not found.');
    }),
  ),

  http.post(
    apiPath('/applications'),
    withScenario('accounts', async ({ request }) => {
      const userId = ownerOf(request);
      const refused = customersOnly(userId);
      if (refused) return refused;
      const key = request.headers.get('idempotency-key');
      if (key === null || !KEY.test(key)) return validationError([fieldIssue('headers', 'Idempotency-Key', key === null ? 'REQUIRED' : 'INVALID_FORMAT', 'Send one Idempotency-Key, a UUID made once for this request.')]);
      const text = await request.text();
      let body = {};
      if (text.trim() !== '') {
        try {
          body = JSON.parse(text);
        } catch {
          return errorResponse({ status: 400, code: 'MALFORMED_JSON', message: 'The request body is not valid JSON.' });
        }
      }
      const keys = isObject(body) ? Object.keys(body) : null;
      if (keys === null || keys.some((name) => name !== 'accountLabel') || (keys.length === 1 && (typeof body.accountLabel !== 'string' || body.accountLabel.trim() === '' || body.accountLabel.length > 80))) {
        return validationError([fieldIssue('body', 'accountLabel', 'INVALID_VALUE', 'The body is empty or holds an accountLabel of 1 to 80 characters.')]);
      }
      const result = submitApplicationFor(userId, { key, body });
      const headers = result.replayed ? { 'Idempotency-Replayed': 'true' } : {};
      if (result.ok) return HttpResponse.json(result.body, { status: 201, headers: { 'X-Request-Id': nextRequestId(), Location: `/api/v1/applications/${result.body.applicationId}`, ...headers } });
      return errorResponse({ status: result.status, code: result.code, message: 'The application could not be made.' });
    }),
  ),
];
