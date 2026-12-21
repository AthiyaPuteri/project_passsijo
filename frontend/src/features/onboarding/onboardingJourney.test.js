// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { AppError } from '../../services/appError.js';
import { ACCOUNT_LABEL_MAX, isApplicationBody, isIdempotencyKey, isRiskAssessmentBody, normalizeApplication, normalizeRiskAssessment, normalizeRiskQuestionnaire, sameAnswers } from '../../utils/onboardingContract.js';
import { createApplicationIntent } from './applicationIntent.js';
import { describeApplicationError, describeApplicationStatus, describeEligibility, isPendingApplication } from './applicationModel.js';
import { ONBOARDING_STATES, describeJourney, describeSteps, deriveOnboardingState } from './onboardingModel.js';
import { answeredCount, describeBand, describeProgress, describeRiskError, firstUnanswered, keepValidAnswers, missingQuestions } from './riskModel.js';

const ready = (data) => ({ status: 'ready', data });
const loading = { status: 'loading', data: null };
const failed = { status: 'error', data: null };
const terms = (over = {}) => ({ purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', policyId: 1, version: 1, status: 'ACCEPTED', permitted: true, allowedActions: ['ACCEPT', 'DECLINE'], lastDecision: { action: 'ACCEPT', version: 1, decidedAt: '2026-12-18T03:00:00Z' }, ...over });
const assessment = (over = {}) => ({ assessmentId: 11, questionnaireVersion: 'SIM-RQ-3', answers: { q1: 'B' }, score: 50, riskBand: 'MODERATE', completedAt: '2026-12-18T03:00:00Z', validUntil: '2027-12-18T03:00:00Z', status: 'CURRENT', ...over });
const application = (over = {}) => ({ applicationId: 21, applicationNumber: 'APP-1', status: 'APPROVED', accountId: 31, ...over });
const derive = (over = {}) => deriveOnboardingState({ authenticated: true, accounts: ready([]), consents: ready([terms()]), assessments: ready([]), applications: ready([]), ...over });

describe('the server-derived state after the terms (Batch 18d)', () => {
  it('reads: loading, or a failed read (never "no assessment" or "no application")', () => {
    expect(derive({ assessments: loading }).state).toBe('riskLoading');
    expect(derive({ applications: loading }).state).toBe('riskLoading');
    expect(derive({ assessments: failed }).state).toBe('riskError');
    expect(derive({ applications: failed }).state).toBe('riskError');
    expect(derive({ assessments: loading, applications: failed }).state).toBe('riskError');
  });
  it('no assessment: the questionnaire is next; an EXPIRED newest one is the same, flagged', () => {
    expect(derive()).toMatchObject({ state: 'readyForRiskAssessment', riskExpired: false, consentCompleted: true });
    expect(derive({ assessments: ready([assessment({ status: 'EXPIRED' })]) })).toMatchObject({ state: 'readyForRiskAssessment', riskExpired: true });
    expect(derive({ assessments: ready([assessment({ status: 'SUPERSEDED' })]) }).state).toBe('readyForRiskAssessment');
  });
  it('a CURRENT newest assessment: the application is next, with that assessment', () => {
    expect(derive({ assessments: ready([assessment()]) })).toMatchObject({ state: 'readyForApplication', assessment: { assessmentId: 11, riskBand: 'MODERATE' } });
  });
  it.each(['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ACTION_REQUIRED'])('an application the server has not decided (%s) is applicationPending, never approved and never an account', (status) => {
    const result = derive({ assessments: ready([assessment()]), applications: ready([application({ status, accountId: null })]) });
    expect(result).toMatchObject({ state: 'applicationPending', application: { status } });
  });
  it('an APPROVED application while GET /accounts lists no account is accountPending (not "done")', () => {
    expect(derive({ assessments: ready([assessment()]), applications: ready([application()]) }).state).toBe('accountPending');
  });
  it('a REJECTED or WITHDRAWN application does not block a new one: the application step is available again', () => {
    for (const status of ['REJECTED', 'WITHDRAWN']) {
      expect(derive({ assessments: ready([assessment()]), applications: ready([application({ status, accountId: null })]) })).toMatchObject({ state: 'readyForApplication', application: { status } });
    }
  });
  it('an account the server lists wins over everything', () => {
    expect(derive({ accounts: ready([{ accountId: 31 }]), assessments: ready([assessment()]), applications: ready([application()]) }).state).toBe('existingAccount');
  });
  it('the terms not accepted keep the customer at the terms, whatever the other reads say', () => {
    expect(derive({ consents: ready([terms({ status: 'NO_DECISION', permitted: false })]), assessments: ready([assessment()]) }).state).toBe('consentPending');
  });
  it('every state is a named one', () => {
    for (const input of [{}, { assessments: loading }, { assessments: failed }, { assessments: ready([assessment()]) }, { applications: ready([application()]) }]) expect(ONBOARDING_STATES).toContain(derive(input).state);
  });
});

describe('the conceptual journey (server state + the local interaction of the mounted steps)', () => {
  const idle = { risk: { status: 'idle', questionnaire: 'ready' }, application: { status: 'idle' } };
  const journey = (state, over = {}) => describeJourney({ state }, { contentAvailable: false, ...idle, ...over });
  it('names the accounts and consent states', () => {
    expect(journey('accountLoading')).toBe('accountLoading');
    expect(journey('accountError')).toBe('accountError');
    expect(journey('consentPending')).toBe('consentBlocked'); // the legal text is unavailable
    expect(journey('consentPending', { contentAvailable: true })).toBe('consentPending');
    expect(journey('riskLoading')).toBe('consentVerified');
  });
  it('names the risk states', () => {
    expect(journey('readyForRiskAssessment', { risk: { status: 'idle', questionnaire: 'loading' } })).toBe('questionnaireLoading');
    expect(journey('readyForRiskAssessment')).toBe('riskIncomplete');
    expect(journey('readyForRiskAssessment', { risk: { status: 'submitting', questionnaire: 'ready' } })).toBe('riskSubmitting');
    expect(journey('readyForRiskAssessment', { risk: { status: 'uncertain', questionnaire: 'ready' } })).toBe('riskUncertain');
  });
  it('names the application and activation states', () => {
    expect(journey('readyForApplication')).toBe('applicationReview');
    expect(journey('readyForApplication', { application: { status: 'submitting' } })).toBe('applicationSubmitting');
    expect(journey('readyForApplication', { application: { status: 'uncertain' } })).toBe('applicationUncertain');
    expect(journey('applicationPending')).toBe('applicationPending');
    expect(journey('accountPending')).toBe('accountConfirmed');
    expect(journey('existingAccount')).toBe('accountConfirmed');
    expect(journey('existingAccount', { application: { status: 'confirmed' } })).toBe('activationAvailable');
  });
});

describe('the steps', () => {
  const texts = (state, options) => describeSteps(state, options).map((step) => `${step.status}:${step.text}`);
  it('follow the server state', () => {
    expect(texts('consentPending')).toEqual(['current:Sedang diisi', 'todo:Belum dimulai', 'todo:Belum dimulai', 'todo:Belum dimulai']);
    expect(texts('readyForRiskAssessment')).toEqual(['done:Selesai', 'current:Sedang diisi', 'todo:Belum dimulai', 'todo:Belum dimulai']);
    expect(texts('readyForApplication')).toEqual(['done:Selesai', 'done:Selesai', 'current:Sedang diisi', 'todo:Belum dimulai']);
    expect(texts('applicationPending')[2]).toBe('current:Sedang diisi');
    expect(texts('accountPending')).toEqual(['done:Selesai', 'done:Selesai', 'done:Selesai', 'current:Menunggu akun terbaca']);
  });
  it('the activation is "Aktif" only when this session confirmed the account', () => {
    expect(texts('existingAccount', { activated: true })).toEqual(['done:Selesai', 'done:Selesai', 'done:Selesai', 'current:Aktif']);
    expect(describeSteps('accountPending').some((step) => step.text === 'Aktif')).toBe(false);
  });
});

describe('the risk model (nothing is scored or invented here)', () => {
  const questions = [{ id: 'q1', options: [{ code: 'A' }, { code: 'B' }] }, { id: 'q2', options: [{ code: 'A' }, { code: 'B' }] }, { id: 'q3', options: [{ code: 'A' }, { code: 'B' }] }];
  it('counts and finds what is unanswered, in the server\'s order', () => {
    expect(answeredCount(questions, { q1: 'A', q3: 'B' })).toBe(2);
    expect(missingQuestions(questions, { q1: 'A' })).toEqual(['q2', 'q3']);
    expect(firstUnanswered(questions, { q1: 'A' })).toBe(1);
    expect(firstUnanswered(questions, { q1: 'A', q2: 'B', q3: 'A' })).toBe(-1);
  });
  it('keeps only the answers that are an option of a question of THIS questionnaire', () => {
    expect(keepValidAnswers(questions, { q1: 'A', q2: 'Z', q9: 'A', q3: 5 })).toEqual({ q1: 'A' });
    expect(keepValidAnswers([], { q1: 'A' })).toEqual({});
  });
  it('says the position and the share, 1-based', () => {
    expect(describeProgress(1, 5)).toEqual({ label: 'Pertanyaan 2 dari 5', percent: 40 });
    expect(describeProgress(0, 0).percent).toBe(0);
  });
  it('words the band the server gave, and refusals in its own words', () => {
    expect(describeBand('CONSERVATIVE')).toBe('Konservatif');
    expect(describeBand('MODERATE')).toBe('Moderat');
    expect(describeBand('AGGRESSIVE')).toBe('Agresif');
    expect(describeBand('X')).toBe('Tidak dikenal');
    const err = (status, code) => describeRiskError(new AppError('SERVER TEXT', { status, code }));
    expect(err(409, 'QUESTIONNAIRE_OUTDATED')).toMatch(/Pertanyaan diperbarui/);
    expect(err(400, 'VALIDATION_FAILED')).toMatch(/tidak menerima/);
    expect(err(403, 'CUSTOMERS_ONLY')).toMatch(/tidak dapat mengisi/);
    for (const text of [err(409, 'QUESTIONNAIRE_OUTDATED'), err(500, 'X')]) expect(text).not.toContain('SERVER TEXT');
  });
});

describe('the application model', () => {
  const eligible = { terms: terms(), assessment: assessment(), hasAccount: false, sessionValid: true, status: 'idle' };
  it('is allowed only with the terms accepted, a CURRENT assessment, no account, a valid session and nothing on the wire', () => {
    expect(describeEligibility(eligible)).toEqual({ allowed: true, reason: null });
  });
  it.each([
    ['no session', { sessionValid: false }, /Sesi Anda tidak tersedia/],
    ['an account', { hasAccount: true }, /sudah ada/],
    ['no terms', { terms: null }, /Ketentuan belum tercatat/],
    ['terms not permitted', { terms: terms({ permitted: false }) }, /Ketentuan belum tercatat/],
    ['no assessment', { assessment: null }, /Profil risiko yang berlaku belum ada/],
    ['an expired assessment', { assessment: assessment({ status: 'EXPIRED' }) }, /Profil risiko yang berlaku belum ada/],
    ['one on the wire', { status: 'submitting' }, /sedang dikirim/],
    ['an unclear outcome', { status: 'uncertain' }, /belum pasti/],
  ])('is refused with %s, and says why', (_name, over, reason) => {
    const result = describeEligibility({ ...eligible, ...over });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(reason);
  });
  it('words every status the contract has, and an unknown one as unknown', () => {
    expect(describeApplicationStatus('UNDER_REVIEW')).toBe('Sedang ditinjau');
    expect(describeApplicationStatus('APPROVED')).toBe('Disetujui');
    expect(describeApplicationStatus('X')).toBe('Status tidak dikenal');
    expect(isPendingApplication({ status: 'SUBMITTED' })).toBe(true);
    expect(isPendingApplication({ status: 'APPROVED' })).toBe(false);
    expect(isPendingApplication(null)).toBe(false);
  });
  it('words definite refusals, and says "no account was made" only where the contract says so; an unknown error is NOT "not created"', () => {
    const err = (status, code) => describeApplicationError(new AppError('SERVER TEXT', { status, code }));
    expect(err(403, 'TERMS_NOT_ACCEPTED')).toMatch(/Tidak ada akun yang dibuat/);
    expect(err(403, 'RISK_PROFILE_REQUIRED')).toMatch(/Tidak ada akun yang dibuat/);
    expect(err(403, 'RISK_PROFILE_EXPIRED')).toMatch(/kedaluwarsa/);
    expect(err(409, 'ACCOUNT_ALREADY_EXISTS')).toMatch(/sudah ada/);
    expect(err(409, 'IDEMPOTENCY_KEY_REUSED')).toMatch(/kunci yang sama/);
    expect(err(401, 'SESSION_EXPIRED')).toMatch(/Masuk lagi/);
    const unknown = err(418, 'TEAPOT');
    expect(unknown).not.toMatch(/belum dibuat|tidak ada akun yang dibuat/i);
    expect(unknown).toMatch(/Periksa keadaan akun/);
    for (const text of [err(403, 'TERMS_NOT_ACCEPTED'), unknown]) expect(text).not.toContain('SERVER TEXT');
  });
});

describe('the application intent (D-08)', () => {
  it('makes one key per intent, a UUID, and keeps the optional label', () => {
    const a = createApplicationIntent('Akun Latihan');
    const b = createApplicationIntent();
    expect(isIdempotencyKey(a.key)).toBe(true);
    expect(a.key).not.toBe(b.key);
    expect(a.label).toBe('Akun Latihan');
    expect(b.label).toBeNull();
    expect(createApplicationIntent('   ').label).toBeNull();
    expect(Object.isFrozen(a)).toBe(true);
  });
  it('refuses a key that is not one', () => {
    expect(() => createApplicationIntent(null, () => '')).toThrow(TypeError);
    expect(() => createApplicationIntent(null, () => 5)).toThrow(TypeError);
  });
});

describe('the onboarding contract', () => {
  const q = { questionnaireVersion: 'SIM-RQ-3', validityMonths: 12, disclaimer: 'x', questions: [{ id: 'q1', text: 'Soal', options: [{ code: 'A', text: 'a' }, { code: 'B', text: 'b' }] }] };
  it('reads a questionnaire, and keeps no points', () => {
    const result = normalizeRiskQuestionnaire({ ...q, questions: [{ ...q.questions[0], options: [{ code: 'A', text: 'a', points: 5 }, { code: 'B', text: 'b' }] }] });
    expect(result.questions[0].options[0]).toEqual({ code: 'A', text: 'a' });
    expect(result.validityMonths).toBe(12);
  });
  it.each([
    ['no questions', { ...q, questions: [] }], ['no version', { ...q, questionnaireVersion: '' }], ['a duplicate question id', { ...q, questions: [q.questions[0], q.questions[0]] }],
    ['one option', { ...q, questions: [{ ...q.questions[0], options: [{ code: 'A', text: 'a' }] }] }], ['a lower-case code', { ...q, questions: [{ ...q.questions[0], options: [{ code: 'a', text: 'a' }, { code: 'B', text: 'b' }] }] }],
    ['a duplicate code', { ...q, questions: [{ ...q.questions[0], options: [{ code: 'A', text: 'a' }, { code: 'A', text: 'b' }] }] }], ['text', 'x'], ['an array', []],
  ])('refuses a questionnaire with %s', (_name, body) => expect(() => normalizeRiskQuestionnaire(body)).toThrow(TypeError));
  it('reads an assessment strictly', () => {
    expect(normalizeRiskAssessment({ ...assessment(), supersedesAssessmentId: null })).toMatchObject({ assessmentId: 11, riskBand: 'MODERATE', status: 'CURRENT' });
    for (const bad of [{ riskBand: 'WILD' }, { status: 'DONE' }, { score: 101 }, { assessmentId: 0 }, { answers: { q1: 'bb' } }, { completedAt: 'not a time' }]) expect(() => normalizeRiskAssessment({ ...assessment(), ...bad })).toThrow(TypeError);
  });
  it('reads an application strictly and drops the server\'s free text', () => {
    const answer = normalizeApplication({ applicationId: 21, applicationNumber: 'APP-1', status: 'APPROVED', accountId: 31, createdAt: '2026-12-18T03:00:00Z', decisionReason: 'SERVER TEXT', riskAssessment: { assessmentId: 11, riskBand: 'MODERATE' } });
    expect(answer).toMatchObject({ applicationId: 21, accountId: 31, riskAssessmentId: 11 });
    expect(JSON.stringify(answer)).not.toContain('SERVER TEXT');
    expect(() => normalizeApplication({ applicationId: 21, applicationNumber: 'APP-1', status: 'APPROVED', accountId: null, createdAt: '2026-12-18T03:00:00Z' })).toThrow(TypeError);
    expect(() => normalizeApplication({ applicationId: 21, applicationNumber: 'APP-1', status: 'LOST', createdAt: '2026-12-18T03:00:00Z' })).toThrow(TypeError);
  });
  it('compares answers in any order, and checks the bodies', () => {
    expect(sameAnswers({ a: 'A', b: 'B' }, { b: 'B', a: 'A' })).toBe(true);
    expect(sameAnswers({ a: 'A' }, { a: 'B' })).toBe(false);
    expect(sameAnswers({ a: 'A' }, { a: 'A', b: 'B' })).toBe(false);
    expect(isRiskAssessmentBody({ questionnaireVersion: 'V', answers: { q1: 'A' } })).toBe(true);
    expect(isApplicationBody({})).toBe(true);
    expect(isApplicationBody({ accountLabel: 'x'.repeat(ACCOUNT_LABEL_MAX + 1) })).toBe(false);
  });
});
