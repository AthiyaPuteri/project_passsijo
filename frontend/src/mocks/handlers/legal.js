import { http } from 'msw';
import { buildLegalApproval } from '../../utils/legalContract.js';
import { listConsentsFor, publishPolicyVersion } from '../consentState.js';
import { DRAFT_CONSENT_TEXT, DRAFT_LEGAL_TEXT } from '../data/legalText.js';
import { apiPath, errorResponse, fieldIssue, jsonResponse, validationError } from '../http.js';
import { isLegalTextWaiting, recordAudit, setLegalTextApproved } from '../staffConsoleState.js';
import { authenticateStaff } from './staffGate.js';

/**
 * The terms and the privacy policy of the mock (backend/src/modules/consent/legalText.routes.js, read only):
 *   GET  /api/v1/legal                  -> the draft of the demo, marked with `draft: true` (the backend never sends that field), for the current version of the terms
 *   GET  /api/v1/staff/legal            -> ADMIN: what customers see now, and the same text waiting until it is approved once
 *   POST /api/v1/staff/legal/approval   -> ADMIN: publishes the next version of the terms | 409 LEGAL_TEXT_NOT_WAITING
 */
const TEXT_HASH = 'd'.repeat(64);

function published() {
  const policies = listConsentsFor(null);
  const terms = policies.find((policy) => policy.purposeCode === 'TERMS_ACCEPTANCE');
  const consents = policies.filter((policy) => Object.hasOwn(DRAFT_CONSENT_TEXT, policy.purposeCode)).map((policy) => [policy.purposeCode, { version: policy.version, ...DRAFT_CONSENT_TEXT[policy.purposeCode] }]);
  return { version: terms.version, publishedAt: terms.publishedAt, draft: true, ...DRAFT_LEGAL_TEXT, consents: Object.fromEntries(consents) };
}
const staffView = () => ({ published: published(), waiting: isLegalTextWaiting() ? { name: '2026-12-28', textSha256: TEXT_HASH, ...DRAFT_LEGAL_TEXT, consents: DRAFT_CONSENT_TEXT } : null });

export const legalHandlers = [
  http.get(apiPath('/legal'), () => jsonResponse(published())),
  http.get(apiPath('/staff/legal'), ({ request }) => authenticateStaff(request, ['ADMIN']).response ?? jsonResponse(staffView())),
  http.post(apiPath('/staff/legal/approval'), async ({ request }) => {
    const gate = authenticateStaff(request, ['ADMIN']);
    if (gate.response) return gate.response;
    const body = (await request.json().catch(() => null)) ?? {};
    const built = buildLegalApproval(body);
    if (!built.ok || Object.keys(body).length !== 2) return validationError([fieldIssue('body', Object.keys(built.problems ?? { body: null })[0], 'INVALID_VALUE', 'Check the body.')]);
    if (!isLegalTextWaiting() || built.body.textSha256 !== TEXT_HASH) return errorResponse({ status: 409, code: 'LEGAL_TEXT_NOT_WAITING', message: 'LEGAL_TEXT_NOT_WAITING' });
    setLegalTextApproved();
    publishPolicyVersion('TERMS_ACCEPTANCE');
    recordAudit(gate.userId, 'LEGAL_TEXT_APPROVED', 'legal_text', '2026-12-28', { reason: built.body.reason });
    return jsonResponse(staffView(), { status: 201 });
  }),
];
