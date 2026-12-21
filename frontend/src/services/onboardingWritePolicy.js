import { isApplicationBody, isRiskAssessmentBody, normalizeApplication, normalizeRiskAssessment, sameAnswers } from '../utils/onboardingContract.js';
import { normalizeConsents } from '../utils/settingsContract.js';

/**
 * The method and path ALLOWLIST of the onboarding write transport (Batch 18c, decision D-07; extended in Batch 18d for the two verified operations). The list is closed and has THREE entries:
 *
 *   recordConsent          POST /me/consents        body { purposeCode: 'TERMS_ACCEPTANCE', version, action: 'ACCEPT' }          201 | 200 Consent                      no Idempotency-Key
 *   submitRiskAssessment   POST /risk-assessments   body { questionnaireVersion, answers: { <question id>: <code A-Z> } }       201 new | 200 the same current result   no Idempotency-Key (the contract has none; the same answers are answered 200)
 *   submitApplication      POST /applications       body {} or { accountLabel }  + header Idempotency-Key (REQUIRED, exactly one)   201 Application (+ account)
 *
 * Source: backend/docs/openapi.yaml (read only). `idempotency` says which header policy an operation has: 'none' (the caller may send no key at all) or 'required' (exactly one key, a UUID the caller made once per intent). Any other
 * path, method, body, header or option is refused and nothing is sent: /orders, funding, runs, community, devices and every other write are NOT here, and a new operation or a wider body is a new, reviewed line and a test.
 * 18c allowed ONLY the terms (the one purpose the backend requires) and only ACCEPT; that stays: no other consent, DECLINE, GRANT or REVOKE.
 *
 * `uncertainOn5xx`: the contract documents only 400, 401, 403, 404 and 409 for these two writes (and 200/201), so ANY 5xx is an answer it does not promise: the server may have recorded the result before it failed. The transport marks such an error
 * `outcomeUncertain`, and the API then reads the server's lists instead of calling it "not done" (the same rule as REG-08 for the registration). The consent keeps the 18c rule.
 *
 * `parse(answer, input)` checks that the answer is about what was asked; it throws a TypeError when it is not (the transport turns that into an INVALID_RESPONSE with an uncertain outcome: the server may have done it).
 * No React, no store, no network.
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const TERMS = 'TERMS_ACCEPTANCE';

export const ONBOARDING_WRITE_OPERATIONS = Object.freeze([
  Object.freeze({
    name: 'recordConsent',
    method: 'POST',
    path: '/me/consents',
    idempotency: 'none',
    validBody: (body) => isObject(body)
      && Object.keys(body).length === 3
      && body.purposeCode === TERMS
      && Number.isInteger(body.version) && body.version >= 1
      && body.action === 'ACCEPT',
    statuses: Object.freeze([200, 201]),
    parse: (answer, { body }) => {
      if (!isObject(answer?.data)) throw new TypeError('The answer is not a Consent.');
      const [consent] = normalizeConsents({ data: [answer.data] });
      if (consent.purposeCode !== body.purposeCode) throw new TypeError('The answer is about another policy.');
      if (consent.lastDecision?.action !== 'ACCEPT' || consent.lastDecision.version !== body.version) throw new TypeError('The answer does not show the decision that was sent.');
      return consent;
    },
  }),
  Object.freeze({
    name: 'submitRiskAssessment',
    method: 'POST',
    path: '/risk-assessments',
    idempotency: 'none',
    uncertainOn5xx: true,
    validBody: isRiskAssessmentBody,
    statuses: Object.freeze([200, 201]),
    parse: (answer, { body }) => {
      if (!isObject(answer?.data)) throw new TypeError('The answer is not a RiskAssessment.');
      const assessment = normalizeRiskAssessment(answer.data);
      if (assessment.questionnaireVersion !== body.questionnaireVersion) throw new TypeError('The answer is about another questionnaire.');
      if (!sameAnswers(assessment.answers, body.answers)) throw new TypeError('The answer does not hold the answers that were sent.');
      if (assessment.status !== 'CURRENT') throw new TypeError('A result that was just recorded is the current one.');
      return assessment;
    },
  }),
  Object.freeze({
    name: 'submitApplication',
    method: 'POST',
    path: '/applications',
    idempotency: 'required',
    uncertainOn5xx: true,
    validBody: isApplicationBody,
    statuses: Object.freeze([201]),
    parse: (answer) => {
      if (!isObject(answer?.data)) throw new TypeError('The answer is not an Application.');
      return normalizeApplication(answer.data);
    },
  }),
]);

/** @returns {typeof ONBOARDING_WRITE_OPERATIONS[number] | null} */
export function matchOnboardingOperation(method, path) {
  if (typeof method !== 'string' || typeof path !== 'string') return null;
  return ONBOARDING_WRITE_OPERATIONS.find((operation) => operation.method === method && operation.path === path) ?? null;
}
