import { findMockUserById, isRegisteredUser } from './auth/index.js';
import { cashActivityOf } from './cashActivity.js';
import { isTermsPermitted } from './consentState.js';
import { ACCOUNT_ID, USER_ID } from './data/anchor.js';
import { withHeldCash } from './orderPlacement.js';
import { cashWithTransfers, performanceWithTransfers } from './runState.js';
import { DISCLAIMER, QUESTIONNAIRE_VERSION, QUESTIONS, SCORING_VERSION, VALIDITY_MONTHS } from './data/risk.js';

/**
 * The memory of the mock onboarding (Batch 18d): per user, the risk assessments, the applications, the idempotency records and the accounts an application opened. It follows the OpenAPI (GET/POST /risk-assessments,
 * GET/POST /applications, GET /applications/{id}, and the account an approved application opens) and the backend rules (backend/src/modules/onboarding, read only). Everything here belongs to ONE user: an assessment,
 * an application or an account of one user is never visible to another, and a customer who registered starts with nothing.
 *
 * Whose state is whose: a customer who registered (handlers/owner.js) starts EMPTY and gets an account only by an approved application; every other caller is the demo customer, who starts with one CURRENT assessment, one APPROVED application
 * and the demo account (served by the older handlers) and can open no other: POST /applications answers 409 ACCOUNT_ALREADY_EXISTS. Memory only; reset after every test and by `bionsMock.resetSettings()`.
 *
 * ASUMSI (A43): the starting cash is the mock's own fixture (the OpenAPI says it comes from the active simulator rules); ids are counters; the mock approves at once (as the backend does) unless a test asks for a review (setApplicationReview).
 * The scoring and validity follow the backend's rules. Orders, virtual transfers and new runs on a synthetic account are simulated like the demo customer's (handlers/tradingScope.js); its runs are kept here.
 */
export const STARTING_CASH_FIXTURE = '100000000.00';
const MAX_POINTS = QUESTIONS.reduce((sum, question) => sum + Math.max(...question.options.map((option) => option.points)), 0);
const LABEL_DEFAULT = 'Akun Simulasi';

const states = new Map();
const counters = { assessment: 100, application: 200, account: 300, run: 400, event: 0 };
const flags = { review: false };

export function resetOnboardingMock() {
  states.clear();
  counters.assessment = 100;
  counters.application = 200;
  counters.account = 300;
  counters.run = 400;
  counters.event = 0;
  flags.review = false;
}

const clone = (value) => structuredClone(value);
const idOf = (userId) => userId ?? USER_ID;
const isIsolated = (userId) => userId !== null && isRegisteredUser(findMockUserById(userId));
const nowIso = () => new Date().toISOString();

function seedFor(userId) {
  if (isIsolated(userId)) return { assessments: [], applications: [], accounts: [], records: new Map() };
  const completedAt = '2026-11-01T01:00:00Z';
  return {
    assessments: [{ assessmentId: 1, questionnaireVersion: QUESTIONNAIRE_VERSION, scoringVersion: SCORING_VERSION, answers: { q1: 'B', q2: 'B', q3: 'B', q4: 'B', q5: 'B' }, score: 50, riskBand: 'MODERATE', completedAt, validUntil: '2027-11-01T01:00:00Z', supersedesAssessmentId: null }],
    applications: [{ applicationId: 1, applicationNumber: 'APP-20261101-DEMO01', mode: 'DEMO', status: 'APPROVED', submittedAt: completedAt, decisionAt: completedAt, decisionReason: 'Approved by the simulator', accountId: ACCOUNT_ID, createdAt: completedAt, riskAssessmentId: 1, events: [] }],
    accounts: [], // the demo account is served by the older handlers
    records: new Map(),
  };
}
function stateOf(userId) {
  const key = idOf(userId);
  if (!states.has(key)) states.set(key, seedFor(userId));
  return states.get(key);
}

// ---------------------------------------------------------------------------------------------- risk

export const questionnaireView = () => ({
  questionnaireVersion: QUESTIONNAIRE_VERSION,
  scoringVersion: SCORING_VERSION,
  validityMonths: VALIDITY_MONTHS,
  disclaimer: DISCLAIMER,
  questions: QUESTIONS.map((question) => ({ id: question.id, text: question.text, options: question.options.map(({ code, text }) => ({ code, text })) })),
});

const assessmentView = (record, status) => ({
  assessmentId: record.assessmentId, questionnaireVersion: record.questionnaireVersion, scoringVersion: record.scoringVersion, answers: { ...record.answers }, score: record.score, riskBand: record.riskBand,
  completedAt: record.completedAt, validUntil: record.validUntil, status, supersedesAssessmentId: record.supersedesAssessmentId,
});
const statusOf = (record, newest) => (!newest ? 'SUPERSEDED' : Date.parse(record.validUntil) > Date.now() ? 'CURRENT' : 'EXPIRED');

/** GET /risk-assessments: newest first; the newest is CURRENT until `validUntil`, then EXPIRED; older ones are SUPERSEDED. */
export function listAssessmentsFor(userId) {
  const { assessments } = stateOf(userId);
  return [...assessments].reverse().map((record, index) => assessmentView(record, statusOf(record, index === 0)));
}

/** @returns {{ ok: true, status: 200 | 201, assessment: object } | { ok: false, status: number, code: string, details?: any, problems?: Array<{ field: string, issue: string }> }} */
export function recordAssessmentFor(userId, { questionnaireVersion, answers }) {
  if (questionnaireVersion !== QUESTIONNAIRE_VERSION) return { ok: false, status: 409, code: 'QUESTIONNAIRE_OUTDATED', details: { currentVersion: QUESTIONNAIRE_VERSION } };
  const problems = [];
  const known = new Set(QUESTIONS.map((question) => question.id));
  for (const key of Object.keys(answers)) if (!known.has(key)) problems.push({ field: `answers.${key}`, issue: 'UNKNOWN_QUESTION' });
  for (const question of QUESTIONS) {
    const value = answers[question.id];
    if (value === undefined) problems.push({ field: `answers.${question.id}`, issue: 'MISSING' });
    else if (!question.options.some((option) => option.code === value)) problems.push({ field: `answers.${question.id}`, issue: 'UNKNOWN_OPTION' });
  }
  if (problems.length > 0) return { ok: false, status: 400, code: 'VALIDATION_FAILED', problems };

  let points = 0;
  const ordered = {};
  for (const question of QUESTIONS) {
    ordered[question.id] = answers[question.id];
    points += question.options.find((option) => option.code === answers[question.id]).points;
  }
  const score = Math.round((points / MAX_POINTS) * 10_000) / 100;
  const riskBand = score < 40 ? 'CONSERVATIVE' : score < 70 ? 'MODERATE' : 'AGGRESSIVE';
  const state = stateOf(userId);
  const latest = state.assessments.at(-1) ?? null;
  if (latest && statusOf(latest, true) === 'CURRENT' && latest.questionnaireVersion === QUESTIONNAIRE_VERSION && JSON.stringify(latest.answers) === JSON.stringify(ordered)) {
    return { ok: true, status: 200, assessment: assessmentView(latest, 'CURRENT') };
  }
  counters.assessment += 1;
  const completed = new Date();
  const end = new Date(completed.getTime());
  end.setUTCMonth(end.getUTCMonth() + VALIDITY_MONTHS);
  const record = { assessmentId: counters.assessment, questionnaireVersion: QUESTIONNAIRE_VERSION, scoringVersion: SCORING_VERSION, answers: ordered, score, riskBand, completedAt: completed.toISOString(), validUntil: end.toISOString(), supersedesAssessmentId: latest?.assessmentId ?? null };
  state.assessments.push(record);
  return { ok: true, status: 201, assessment: assessmentView(record, 'CURRENT') };
}

/** TEST HOOK: every assessment of the user has passed its validity (the newest becomes EXPIRED). */
export function expireAssessmentsFor(userId) {
  for (const record of stateOf(userId).assessments) record.validUntil = '2020-01-01T00:00:00Z';
}

// ---------------------------------------------------------------------------------------------- accounts

const activeRunOf = (account) => account.runs.at(-1); // a new run archives the one before it
const runView = (run) => ({ ...run, rulesVersion: 'SIM-RULES-1.2', engineVersion: 'SIM-ENGINE-1.0', cashAvailabilityPolicy: 'SETTLED_ONLY' });
const accountView = (account) => ({
  accountId: account.accountId, label: account.label, mode: 'PAPER', currency: 'IDR', status: 'ACTIVE', createdAt: account.createdAt,
  activeRun: { paperRunId: activeRunOf(account).paperRunId, runNumber: activeRunOf(account).runNumber, startedAt: activeRunOf(account).startedAt, rulesVersion: 'SIM-RULES-1.2', cashAvailabilityPolicy: 'SETTLED_ONLY' },
});

/** The accounts a customer who registered OWNS (an approved application opened them). */
export const listOwnAccounts = (userId) => stateOf(userId).accounts.map(accountView);
const ownAccount = (userId, accountId) => stateOf(userId).accounts.find((account) => account.accountId === accountId) ?? null;
export const ownsAccount = (userId, accountId) => ownAccount(userId, accountId) !== null;

/** A run of an account this user owns; the active one when `paperRunId` is null. Null when there is none. */
export function ownRun(userId, accountId, paperRunId) {
  const account = ownAccount(userId, accountId);
  const run = account && (paperRunId === null ? activeRunOf(account) : account.runs.find((item) => item.paperRunId === paperRunId));
  return run ? runView(run) : null;
}

/** "Mulai run baru" on an account this user owns: the active run is archived at `at` and a new, empty one is active. @returns {object} the new run */
export function startOwnRun(userId, accountId, at) {
  const account = ownAccount(userId, accountId);
  const previous = activeRunOf(account);
  Object.assign(previous, { status: 'ARCHIVED', endedAt: at });
  counters.run += 1;
  account.runs.push({ paperRunId: counters.run, runNumber: previous.runNumber + 1, status: 'ACTIVE', startedAt: at, endedAt: null });
  return runView(activeRunOf(account));
}

/** What the account-scoped reads answer for an account this user OWNS (a run has its starting cash, what the virtual transfers moved and what open BUY orders hold; nothing is ever filled, so no positions). The active run when `paperRunId` is null. `null` when the user does not own it; `{ runMissing: true }` for a run that is not of this account. */
export function ownAccountRead(userId, accountId, part, { paperRunId = null, search = null } = {}) {
  const account = ownAccount(userId, accountId);
  if (account === null) return null;
  const run = ownRun(userId, accountId, paperRunId);
  if (run === null) return { runMissing: true };
  const cash = account.startingCash;
  if (part === 'detail') return { body: { ...accountView(account), runs: account.runs.map(runView) } };
  if (part === 'cash') {
    return { body: withHeldCash(cashWithTransfers({ accountId, paperRunId: run.paperRunId, runStatus: run.status, currency: 'IDR', settledCash: cash, reservedForBuyOrders: '0.00', unsettledBuyPayables: '0.00', unsettledSellReceivables: '0.00', pendingWithdrawals: '0.00', buyingPower: cash, withdrawableCash: cash, asOf: nowIso() }, run.paperRunId), run.paperRunId) };
  }
  if (part === 'activity') return { lines: cashActivityOf(run, cash), paperRunId: run.paperRunId };
  if (part === 'positions') return { body: { accountId, paperRunId: run.paperRunId, data: [] } };
  if (part === 'performance') {
    return { body: performanceWithTransfers({ accountId, paperRunId: run.paperRunId, currency: 'IDR', asOf: nowIso(), method: 'VAL-1.0', valuationComplete: true, valuationStale: false, missingPriceInstrumentIds: [], settledCash: cash, unsettledSellReceivables: '0.00', unsettledBuyPayables: '0.00', marketValue: '0.00', totalEquity: cash, netContributions: cash, netProfitLoss: '0.00', realizedProfitLoss: '0.00', unrealizedProfitLoss: '0.00', carryingCost: '0.00', returnPercent: '0.00', holdings: [] }, run.paperRunId) };
  }
  if (part === 'documents') {
    const page = Number(search?.get('page') ?? 1);
    const pageSize = Number(search?.get('pageSize') ?? 20);
    return { body: { data: [], page: Number.isInteger(page) && page > 0 ? page : 1, pageSize: Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 20, total: 0 } };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------- applications

const applicationView = (record, { withAccount = false, userId = null } = {}) => ({
  applicationId: record.applicationId, applicationNumber: record.applicationNumber, mode: 'DEMO', status: record.status, submittedAt: record.submittedAt, decisionAt: record.decisionAt, decisionReason: record.decisionReason,
  accountId: record.accountId, createdAt: record.createdAt,
  riskAssessment: record.riskAssessmentId === null ? null : (() => { const found = stateOf(userId).assessments.find((item) => item.assessmentId === record.riskAssessmentId); return found ? { assessmentId: found.assessmentId, riskBand: found.riskBand, questionnaireVersion: found.questionnaireVersion } : null; })(),
  ...(withAccount && record.accountId !== null ? { account: { ...accountView(ownAccount(userId, record.accountId)), startingCash: ownAccount(userId, record.accountId).startingCash } } : {}),
});

export const listApplicationsFor = (userId) => [...stateOf(userId).applications].reverse().map((record) => applicationView(record, { userId }));

export function getApplicationFor(userId, applicationId) {
  const record = stateOf(userId).applications.find((item) => item.applicationId === applicationId);
  return record ? { ...applicationView(record, { userId }), events: clone(record.events) } : null;
}

const hasAccount = (userId) => (isIsolated(userId) ? stateOf(userId).accounts.length > 0 : true);

/** TEST HOOK: the next application is taken for review: it is stored as UNDER_REVIEW and opens NO account (the OpenAPI lists the status; the backend approves at once). */
export function setApplicationReview(on) {
  flags.review = on === true;
}

/** TEST HOOK: an application the mock decided is now APPROVED and its account is opened (the end of a review). */
export function approvePendingApplicationFor(userId) {
  const state = stateOf(userId);
  const record = [...state.applications].reverse().find((item) => item.status === 'UNDER_REVIEW' || item.status === 'SUBMITTED');
  if (!record) return null;
  openAccount(userId, record, state);
  return record.applicationId;
}

function openAccount(userId, record, state) {
  counters.account += 1;
  counters.run += 1;
  const createdAt = nowIso();
  state.accounts.push({ accountId: counters.account, label: record.accountLabel, createdAt, startingCash: STARTING_CASH_FIXTURE, runs: [{ paperRunId: counters.run, runNumber: 1, status: 'ACTIVE', startedAt: createdAt, endedAt: null }] });
  record.status = 'APPROVED';
  record.accountId = counters.account;
  record.decisionAt = createdAt;
  record.decisionReason = 'Approved by the simulator';
  counters.event += 1;
  record.events.push({ sequenceNo: record.events.length + 1, eventType: 'APPROVED', actorType: 'SYSTEM', occurredAt: createdAt, reason: null });
}

/**
 * POST /applications for `userId`, with the Idempotency-Key and the body. The checks follow the backend's order: the same key replays the stored answer (same body) or is IDEMPOTENCY_KEY_REUSED (another body); then terms, risk profile and the
 * account. A 403 is NOT stored for the key (so the same key works after the customer accepts the terms or answers the questionnaire); a 201 and ACCOUNT_ALREADY_EXISTS are.
 * @returns {{ ok: true, status: 201, replayed: boolean, body: object } | { ok: false, status: number, code: string, replayed?: boolean }}
 */
export function submitApplicationFor(userId, { key, body }) {
  const state = stateOf(userId);
  const fingerprint = JSON.stringify(body ?? {});
  const stored = state.records.get(key);
  if (stored) {
    if (stored.fingerprint !== fingerprint) return { ok: false, status: 409, code: 'IDEMPOTENCY_KEY_REUSED' };
    return { ...clone(stored.answer), replayed: true };
  }
  const remember = (answer) => {
    state.records.set(key, { fingerprint, answer: clone(answer) });
    return { ...answer, replayed: false };
  };
  if (!isTermsPermitted(userId)) return { ok: false, status: 403, code: 'TERMS_NOT_ACCEPTED' };
  const newest = state.assessments.at(-1) ?? null;
  if (newest === null) return { ok: false, status: 403, code: 'RISK_PROFILE_REQUIRED' };
  if (statusOf(newest, true) !== 'CURRENT') return { ok: false, status: 403, code: 'RISK_PROFILE_EXPIRED' };
  if (hasAccount(userId)) return remember({ ok: false, status: 409, code: 'ACCOUNT_ALREADY_EXISTS' });

  counters.application += 1;
  const at = nowIso();
  const record = {
    applicationId: counters.application, applicationNumber: `APP-${at.slice(0, 10).replaceAll('-', '')}-${String(counters.application).padStart(6, '0')}`, status: flags.review ? 'UNDER_REVIEW' : 'SUBMITTED', submittedAt: at, decisionAt: null,
    decisionReason: null, accountId: null, createdAt: at, riskAssessmentId: newest.assessmentId, accountLabel: typeof body?.accountLabel === 'string' ? body.accountLabel : LABEL_DEFAULT,
    events: [{ sequenceNo: 1, eventType: 'CREATED', actorType: 'CUSTOMER', occurredAt: at, reason: null }, { sequenceNo: 2, eventType: 'SUBMITTED', actorType: 'CUSTOMER', occurredAt: at, reason: null }],
  };
  state.applications.push(record);
  if (!flags.review) openAccount(userId, record, state);
  return remember({ ok: true, status: 201, body: applicationView(record, { withAccount: record.accountId !== null, userId }) });
}
