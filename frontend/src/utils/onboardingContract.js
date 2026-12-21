import { isValidId } from './identifiers.js';

/**
 * The contract of the onboarding reads and writes of Batch 18d (backend/docs/openapi.yaml, read only), as pure functions. No React, no network, no store. Strict: an answer that is not what the contract promises throws a
 * TypeError (the service turns it into INVALID_RESPONSE). Only fields of the contract are kept, and the server's free text (`decisionReason`, `disclaimer` is kept only as text for the screen) is never used for logic.
 *
 *   GET  /risk-questionnaire   { questionnaireVersion, scoringVersion, validityMonths, disclaimer, questions: [{ id, text, options: [{ code, text }] }] }   (no points: the SERVER scores)
 *   GET  /risk-assessments     { data: [RiskAssessment] } newest first; status CURRENT | EXPIRED | SUPERSEDED
 *   POST /risk-assessments     { questionnaireVersion, answers: { <question id>: <option code A-Z> } }  201 new | 200 the same answers are my current result | 400 | 403 | 409 QUESTIONNAIRE_OUTDATED
 *   GET  /applications         { data: [Application] } newest first
 *   POST /applications         { accountLabel? } + Idempotency-Key  201 Application (+ account with startingCash)
 */
export const RISK_BANDS = Object.freeze(['CONSERVATIVE', 'MODERATE', 'AGGRESSIVE']);
export const ASSESSMENT_STATUSES = Object.freeze(['CURRENT', 'EXPIRED', 'SUPERSEDED']);
export const APPLICATION_STATUSES = Object.freeze(['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ACTION_REQUIRED', 'APPROVED', 'REJECTED', 'WITHDRAWN']);
/** Statuses of an application the server has NOT decided yet: an account is not (yet) created by it. */
export const PENDING_APPLICATION_STATUSES = Object.freeze(['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ACTION_REQUIRED']);

export const QUESTION_ID = /^[A-Za-z0-9_]{1,20}$/;
export const OPTION_CODE = /^[A-Z]$/;
export const ACCOUNT_LABEL_MAX = 80;
const MONEY = /^-?(0|[1-9]\d*)\.\d{2}$/;
const IDEMPOTENCY_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = (message) => {
  throw new TypeError(message);
};
const text = (value, name, { min = 1, max = 500 } = {}) => {
  if (typeof value !== 'string' || value.length < min || value.length > max) fail(`${name} must be a text of ${min} to ${max} characters`);
  return value;
};
const nullableText = (value, name, max) => (value === null || value === undefined ? null : text(value, name, { min: 0, max }));
const instant = (value, name) => {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) fail(`${name} must be a time`);
  return value;
};
const nullableInstant = (value, name) => (value === null || value === undefined ? null : instant(value, name));
const oneOf = (value, list, name) => {
  if (!list.includes(value)) fail(`${name} is not one of the contract values`);
  return value;
};

export const isIdempotencyKey = (value) => typeof value === 'string' && IDEMPOTENCY_KEY.test(value);

/** GET /risk-questionnaire */
export function normalizeRiskQuestionnaire(body) {
  if (!isObject(body)) fail('the questionnaire must be an object');
  const questionnaireVersion = text(body.questionnaireVersion, 'questionnaireVersion', { max: 30 });
  if (!Array.isArray(body.questions) || body.questions.length === 0 || body.questions.length > 50) fail('questions must be a list of 1 to 50');
  const ids = new Set();
  const questions = body.questions.map((raw) => {
    if (!isObject(raw)) fail('a question must be an object');
    if (typeof raw.id !== 'string' || !QUESTION_ID.test(raw.id) || ids.has(raw.id)) fail('a question needs a unique id');
    ids.add(raw.id);
    if (!Array.isArray(raw.options) || raw.options.length < 2 || raw.options.length > 10) fail('a question needs 2 to 10 options');
    const codes = new Set();
    const options = raw.options.map((option) => {
      if (!isObject(option) || typeof option.code !== 'string' || !OPTION_CODE.test(option.code) || codes.has(option.code)) fail('an option needs a unique code A-Z');
      codes.add(option.code);
      return Object.freeze({ code: option.code, text: text(option.text, 'option text', { max: 300 }) });
    });
    return Object.freeze({ id: raw.id, text: text(raw.text, 'question text'), options: Object.freeze(options) });
  });
  const months = body.validityMonths;
  return Object.freeze({
    questionnaireVersion,
    validityMonths: Number.isInteger(months) && months > 0 ? months : null,
    disclaimer: nullableText(body.disclaimer, 'disclaimer', 1000),
    questions: Object.freeze(questions),
  });
}

/** One RiskAssessment (a list item of GET, or the answer of POST). */
export function normalizeRiskAssessment(raw) {
  if (!isObject(raw)) fail('an assessment must be an object');
  if (!isValidId(raw.assessmentId)) fail('assessmentId must be a positive whole number');
  if (!isObject(raw.answers)) fail('answers must be an object');
  const answers = {};
  for (const [key, value] of Object.entries(raw.answers)) {
    if (!QUESTION_ID.test(key) || typeof value !== 'string' || !OPTION_CODE.test(value)) fail('answers must map question ids to option codes');
    answers[key] = value;
  }
  const score = raw.score === null || raw.score === undefined ? null : raw.score;
  if (score !== null && (typeof score !== 'number' || score < 0 || score > 100)) fail('score must be 0 to 100');
  return Object.freeze({
    assessmentId: raw.assessmentId,
    questionnaireVersion: text(raw.questionnaireVersion, 'questionnaireVersion', { max: 30 }),
    answers: Object.freeze(answers),
    score,
    riskBand: oneOf(raw.riskBand, RISK_BANDS, 'riskBand'),
    completedAt: instant(raw.completedAt, 'completedAt'),
    validUntil: nullableInstant(raw.validUntil, 'validUntil'),
    status: oneOf(raw.status, ASSESSMENT_STATUSES, 'status'),
  });
}

/** GET /risk-assessments */
export function normalizeRiskAssessments(body) {
  if (!isObject(body) || !Array.isArray(body.data) || body.data.length > 200) fail('data must be a list');
  return body.data.map(normalizeRiskAssessment);
}

const money = (value, name) => {
  if (typeof value !== 'string' || !MONEY.test(value)) fail(`${name} must be an exact amount with two decimals`);
  return value;
};

function normalizeAccountOfApplication(raw) {
  if (!isObject(raw)) fail('account must be an object');
  if (!isValidId(raw.accountId)) fail('accountId must be a positive whole number');
  const run = raw.activeRun === null || raw.activeRun === undefined ? null : raw.activeRun;
  if (run !== null && (!isObject(run) || !isValidId(run.paperRunId))) fail('activeRun is not a run');
  return Object.freeze({
    accountId: raw.accountId,
    label: text(raw.label, 'label', { max: 200 }),
    mode: text(raw.mode, 'mode', { max: 20 }),
    currency: text(raw.currency, 'currency', { max: 8 }),
    status: text(raw.status, 'status', { max: 20 }),
    activeRun: run === null ? null : Object.freeze({ paperRunId: run.paperRunId, runNumber: Number.isInteger(run.runNumber) && run.runNumber >= 1 ? run.runNumber : null }),
    startingCash: raw.startingCash === undefined || raw.startingCash === null ? null : money(raw.startingCash, 'startingCash'),
  });
}

/** One Application (a list item of GET, or the answer of POST, which also carries `account`). `decisionReason` is server text: it is not kept. */
export function normalizeApplication(raw) {
  if (!isObject(raw)) fail('an application must be an object');
  if (!isValidId(raw.applicationId)) fail('applicationId must be a positive whole number');
  const status = oneOf(raw.status, APPLICATION_STATUSES, 'status');
  const accountId = raw.accountId === null || raw.accountId === undefined ? null : raw.accountId;
  if (accountId !== null && !isValidId(accountId)) fail('accountId must be a positive whole number or null');
  if (status === 'APPROVED' && accountId === null) fail('an approved application names its account');
  const account = raw.account === undefined || raw.account === null ? null : normalizeAccountOfApplication(raw.account);
  if (account !== null && account.accountId !== accountId) fail('the account is not the one of the application');
  const risk = raw.riskAssessment === undefined || raw.riskAssessment === null ? null : raw.riskAssessment;
  if (risk !== null && (!isObject(risk) || !isValidId(risk.assessmentId))) fail('riskAssessment is not a reference');
  return Object.freeze({
    applicationId: raw.applicationId,
    applicationNumber: text(raw.applicationNumber, 'applicationNumber', { max: 60 }),
    status,
    submittedAt: nullableInstant(raw.submittedAt, 'submittedAt'),
    decisionAt: nullableInstant(raw.decisionAt, 'decisionAt'),
    accountId,
    createdAt: instant(raw.createdAt, 'createdAt'),
    riskAssessmentId: risk === null ? null : risk.assessmentId,
    account,
  });
}

/** GET /applications */
export function normalizeApplications(body) {
  if (!isObject(body) || !Array.isArray(body.data) || body.data.length > 200) fail('data must be a list');
  return body.data.map(normalizeApplication);
}

/** Does the list hold an assessment that is CURRENT now? The newest one decides (a CURRENT one is always the newest). */
export const currentAssessmentOf = (assessments) => (assessments.length > 0 && assessments[0].status === 'CURRENT' ? assessments[0] : null);

/** The answers equal, key by key, in any order. */
export function sameAnswers(a, b) {
  const left = Object.keys(a).sort();
  const right = Object.keys(b).sort();
  return left.length === right.length && left.every((key, index) => key === right[index] && a[key] === b[key]);
}

/** The body of POST /risk-assessments, exactly: no other field, a version, and answers that are option codes of question ids. */
export function isRiskAssessmentBody(body) {
  if (!isObject(body) || Object.keys(body).length !== 2) return false;
  if (typeof body.questionnaireVersion !== 'string' || body.questionnaireVersion.length < 1 || body.questionnaireVersion.length > 30) return false;
  if (!isObject(body.answers)) return false;
  const entries = Object.entries(body.answers);
  return entries.length >= 1 && entries.length <= 50 && entries.every(([key, value]) => QUESTION_ID.test(key) && typeof value === 'string' && OPTION_CODE.test(value));
}

/** The body of POST /applications: `{}` or `{ accountLabel }` with a label of 1 to 80 characters, and nothing else. */
export function isApplicationBody(body) {
  if (!isObject(body)) return false;
  const keys = Object.keys(body);
  if (keys.length === 0) return true;
  return keys.length === 1 && keys[0] === 'accountLabel' && typeof body.accountLabel === 'string' && body.accountLabel.trim() !== '' && body.accountLabel.length <= ACCOUNT_LABEL_MAX;
}
