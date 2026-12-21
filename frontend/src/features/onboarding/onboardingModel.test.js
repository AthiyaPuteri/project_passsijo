// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { AppError } from '../../services/appError.js';
import { ONBOARDING_STATES, accountsConfirmedEmpty, describeAcceptError, describeSteps, describeTerms, deriveOnboardingState, termsPolicyOf } from './onboardingModel.js';
import { getTermsContent } from './termsContent.js';

const loading = { status: 'loading', data: null };
const failed = { status: 'error', data: null };
const ready = (data) => ({ status: 'ready', data });
const account = { accountId: 1, label: 'Akun', mode: 'PAPER', currency: 'IDR', status: 'ACTIVE', activeRun: null };
const terms = (over = {}) => ({ purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', policyId: 7, version: 1, status: 'NO_DECISION', permitted: false, publishedAt: '2026-12-01T00:00:00Z', allowedActions: ['ACCEPT', 'DECLINE'], lastDecision: null, ...over });
const derive = (input) => deriveOnboardingState({ authenticated: true, accounts: ready([]), consents: loading, ...input });

describe('the state is derived from what the server said, and nothing else', () => {
  it('no signed-in customer: sessionUnavailable, whatever the reads say', () => {
    expect(derive({ authenticated: false, accounts: ready([account]) }).state).toBe('sessionUnavailable');
    expect(derive({ authenticated: undefined }).state).toBe('sessionUnavailable');
  });
  it('the accounts read: loading, failed (NOT "no account") or an account', () => {
    expect(derive({ accounts: loading }).state).toBe('accountLoading');
    expect(derive({ accounts: failed }).state).toBe('accountError');
    expect(derive({ accounts: ready([account]) }).state).toBe('existingAccount');
  });
  it('an existing account wins over any consent state (consent alone never decides)', () => {
    for (const consents of [loading, failed, ready([]), ready([terms()]), ready([terms({ permitted: true, status: 'ACCEPTED' })])]) {
      expect(derive({ accounts: ready([account]), consents }).state).toBe('existingAccount');
    }
  });
  it('no account: the consents read loading or failed', () => {
    expect(derive({ consents: loading }).state).toBe('consentLoading');
    expect(derive({ consents: failed }).state).toBe('consentError');
  });
  it('no account and no terms policy listed: consentUnavailable', () => {
    expect(derive({ consents: ready([]) })).toMatchObject({ state: 'consentUnavailable', terms: null, consentCompleted: false });
    expect(derive({ consents: ready([{ ...terms(), purposeCode: 'OPTIONAL_ANALYTICS' }]) }).state).toBe('consentUnavailable');
  });
  it.each([
    ['no decision', { status: 'NO_DECISION' }], ['an older version', { status: 'OUTDATED' }], ['declined', { status: 'DECLINED' }],
  ])('no account and the terms are %s: consentPending', (_name, over) => {
    expect(derive({ consents: ready([terms(over)]) })).toMatchObject({ state: 'consentPending', consentCompleted: false, terms: { purposeCode: 'TERMS_ACCEPTANCE' } });
  });
  it('no account and the terms are accepted: the risk reads come next (riskLoading), and consent is completed but onboarding is NOT', () => {
    expect(derive({ consents: ready([terms({ status: 'ACCEPTED', permitted: true })]) })).toMatchObject({ state: 'riskLoading', consentCompleted: true });
  });
  it('only TERMS_ACCEPTANCE counts: another accepted consent does not complete the step, and nothing maps marketing to it', () => {
    const marketing = { ...terms({ status: 'GRANTED', permitted: true }), purposeCode: 'MARKETING_COMMUNICATIONS', policyKind: 'CONSENT' };
    expect(derive({ consents: ready([marketing, terms()]) }).state).toBe('consentPending');
    expect(termsPolicyOf([marketing])).toBeNull();
  });
  it('every state it can return is a named one, and no field called onboardingCompleted exists', () => {
    const all = [derive({ authenticated: false }), derive({ accounts: loading }), derive({ accounts: failed }), derive({ accounts: ready([account]) }), derive({ consents: loading }), derive({ consents: failed }), derive({ consents: ready([]) }), derive({ consents: ready([terms()]) }), derive({ consents: ready([terms({ permitted: true })]) })];
    for (const item of all) {
      expect(ONBOARDING_STATES).toContain(item.state);
      expect(Object.keys(item).sort()).toEqual(['application', 'assessment', 'consentCompleted', 'riskExpired', 'state', 'terms']);
    }
  });
});

describe('the redirect decision of /app (D-05)', () => {
  const sections = (positions) => ({ positions, hero: { status: 'ready' } });
  it('only a CONFIRMED empty accounts list redirects', () => {
    expect(accountsConfirmedEmpty(sections({ status: 'empty', reason: 'noAccount' }))).toBe(true);
  });
  it.each([
    ['still loading', { status: 'loading' }], ['the accounts read failed', { status: 'error' }], ['an account without a run', { status: 'empty', reason: 'noRun' }],
    ['an empty positions list of an existing account', { status: 'empty' }], ['ready', { status: 'ready' }],
  ])('%s does not redirect', (_name, positions) => expect(accountsConfirmedEmpty(sections(positions))).toBe(false));
  it('nothing, or a malformed value, does not redirect', () => {
    for (const value of [undefined, null, {}, { positions: null }]) expect(accountsConfirmedEmpty(value)).toBe(false);
  });
});

describe('steps and words', () => {
  it('the first step is being filled; the others have not begun', () => {
    expect(describeSteps('consentPending').map((step) => step.text)).toEqual(['Sedang diisi', 'Belum dimulai', 'Belum dimulai', 'Belum dimulai']);
  });
  it('after the terms: the terms are done and the risk profile is being filled', () => {
    expect(describeSteps('readyForRiskAssessment').map((step) => step.status)).toEqual(['done', 'current', 'todo', 'todo']);
  });
  it('describes the terms with only contract fields, in words', () => {
    expect(describeTerms(terms())).toMatchObject({ version: 1, standingLabel: 'Belum ada keputusan', permitted: false, canAccept: true, outdated: false });
    expect(describeTerms(terms({ status: 'OUTDATED' }))).toMatchObject({ standingLabel: 'Versi baru, perlu keputusan ulang', outdated: true });
    expect(describeTerms(terms({ status: 'ACCEPTED', permitted: true, lastDecision: { action: 'ACCEPT', version: 1, decidedAt: '2026-12-18T03:00:00Z' } }))).toMatchObject({ permitted: true, decidedAt: '2026-12-18T03:00:00Z' });
    expect(describeTerms(terms({ allowedActions: ['DECLINE'] })).canAccept).toBe(false);
  });
  it('writes definite refusals in its own words, never the server text', () => {
    const err = (status, code) => describeAcceptError(new AppError('SERVER TEXT', { status, code }));
    expect(err(409, 'POLICY_VERSION_OUTDATED')).toMatch(/Versi terbaru sudah dimuat/);
    expect(err(404, 'POLICY_NOT_FOUND')).toMatch(/tidak ditemukan/);
    expect(err(400, 'VALIDATION_FAILED')).toMatch(/tidak menerima/);
    expect(err(401, 'SESSION_EXPIRED')).toMatch(/Masuk lagi/);
    expect(err(503, 'DATABASE_BUSY')).toMatch(/Periksa lagi sebelum mengulang/);
    for (const text of [err(409, 'POLICY_VERSION_OUTDATED'), err(500, 'X'), err(418, 'X')]) expect(text).not.toContain('SERVER TEXT');
  });
});

describe('the authoritative terms text (D-04)', () => {
  it('does not exist yet: the content is null, so no acceptance can be offered', () => {
    expect(getTermsContent()).toBeNull();
  });
});
