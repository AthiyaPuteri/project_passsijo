import { PENDING_APPLICATION_STATUSES, currentAssessmentOf } from '../../utils/onboardingContract.js';
import { translate } from '../../i18n/translate.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { ONBOARDING_MESSAGES } from './messages.js';

const wordsOf = (language) => (key, values) => translate(ONBOARDING_MESSAGES, language, key, values);

/**
 * The onboarding state of Batch 18c (extended in 18d), as PURE functions of what the SERVER said (D-06): no storage, no flag, no guess. There is NO backend field named `onboardingCompleted`; the account's own existence is the only fact for "done".
 * A customer has finished onboarding exactly when GET /accounts lists an account. Consent alone never means "done", and neither does a risk assessment or an application that has not opened an account.
 *
 *   sessionUnavailable        no signed-in customer to ask for
 *   accountLoading            GET /accounts not answered yet
 *   accountError              GET /accounts failed: NOT read as "no account"
 *   existingAccount           GET /accounts lists an account: onboarding is not needed
 *   consentLoading | consentError    no account; GET /me/consents not answered / failed
 *   consentUnavailable        no account; the server lists NO terms policy (TERMS_ACCEPTANCE): nothing to accept
 *   consentPending            no account; the terms are not accepted on their CURRENT version (no decision, an older version, or declined). Whether the customer CAN accept them depends on the legal text (features/legal/useLegalText.js)
 *   riskLoading | riskError   the terms are accepted; GET /risk-assessments and GET /applications not answered / one failed
 *   readyForRiskAssessment    the terms are accepted and there is no CURRENT assessment (none, or the newest is EXPIRED): the risk questionnaire is next
 *   readyForApplication       the terms are accepted and the newest assessment is CURRENT: the application is next
 *   applicationPending        the server holds an application it has not decided (a status of PENDING_APPLICATION_STATUSES) and there is no account: NOT approved
 *   accountPending            the server holds an APPROVED application but GET /accounts does not list its account yet
 */
export const ONBOARDING_STATES = Object.freeze(['sessionUnavailable', 'accountLoading', 'accountError', 'existingAccount', 'consentLoading', 'consentError', 'consentUnavailable', 'consentPending', 'riskLoading', 'riskError', 'readyForRiskAssessment', 'readyForApplication', 'applicationPending', 'accountPending']);

const TERMS = 'TERMS_ACCEPTANCE';
const WAITING = Object.freeze({ status: 'loading', data: null });

/** The terms policy among the consents, or null. */
export const termsPolicyOf = (consents) => (Array.isArray(consents) ? consents.find((item) => item.purposeCode === TERMS) ?? null : null);

/**
 * @param {object} input
 * @param {boolean} input.authenticated a signed-in customer exists (the route guard already decided; this only says so)
 * @param {{ status: 'loading' | 'error' | 'ready', data: Array<object> | null }} input.accounts
 * @param {{ status: 'loading' | 'error' | 'ready', data: Array<object> | null }} input.consents
 * @param {{ status: 'loading' | 'error' | 'ready', data: Array<object> | null }} [input.assessments] GET /risk-assessments (read only once the terms are accepted)
 * @param {{ status: 'loading' | 'error' | 'ready', data: Array<object> | null }} [input.applications] GET /applications (read only once the terms are accepted)
 * @returns {{ state: typeof ONBOARDING_STATES[number], terms: object | null, consentCompleted: boolean, assessment: object | null, riskExpired: boolean, application: object | null }}
 */
export function deriveOnboardingState({ authenticated, accounts, consents, assessments = WAITING, applications = WAITING }) {
  const result = (state, extra = {}) => ({ state, terms: null, consentCompleted: false, assessment: null, riskExpired: false, application: null, ...extra });
  if (authenticated !== true) return result('sessionUnavailable');
  if (accounts.status === 'loading') return result('accountLoading');
  if (accounts.status === 'error') return result('accountError');
  if (accounts.data.length > 0) return result('existingAccount');
  if (consents.status === 'loading') return result('consentLoading');
  if (consents.status === 'error') return result('consentError');
  const terms = termsPolicyOf(consents.data);
  if (terms === null) return result('consentUnavailable');
  if (terms.permitted !== true) return result('consentPending', { terms });
  const base = { terms, consentCompleted: true };
  if (assessments.status === 'error' || applications.status === 'error') return result('riskError', base);
  if (assessments.status === 'loading' || applications.status === 'loading') return result('riskLoading', base);
  const pending = applications.data.find((item) => PENDING_APPLICATION_STATUSES.includes(item.status)) ?? null;
  const approved = applications.data.find((item) => item.status === 'APPROVED') ?? null;
  if (approved !== null) return result('accountPending', { ...base, application: approved });
  if (pending !== null) return result('applicationPending', { ...base, application: pending });
  const current = currentAssessmentOf(assessments.data);
  if (current !== null) return result('readyForApplication', { ...base, assessment: current, application: applications.data[0] ?? null });
  return result('readyForRiskAssessment', { ...base, riskExpired: assessments.data[0]?.status === 'EXPIRED', assessment: assessments.data[0] ?? null });
}

/**
 * The conceptual state of the whole journey: the server-derived state of `deriveOnboardingState` and the local interaction of the mounted steps (a risk write or an application write on the wire or of unclear outcome). Pure; nothing in it is stored.
 *   accountLoading | accountError | consentBlocked (the terms are to be decided but the legal text is unavailable) | consentPending (decidable) | consentVerified (the terms are accepted and what follows is being read)
 *   questionnaireLoading | riskIncomplete | riskSubmitting | riskUncertain | riskVerified
 *   applicationReview | applicationSubmitting | applicationUncertain | applicationPending | accountConfirmed | activationAvailable
 * @param {{ state: string }} server
 * @param {{ contentAvailable: boolean, risk: { status: string, questionnaire: string }, application: { status: string } }} local
 */
export function describeJourney(server, { contentAvailable, risk, application }) {
  const { state } = server;
  if (state === 'sessionUnavailable' || state === 'accountLoading') return 'accountLoading';
  if (state === 'accountError') return 'accountError';
  if (state === 'existingAccount') return application.status === 'confirmed' ? 'activationAvailable' : 'accountConfirmed';
  if (state === 'consentLoading' || state === 'consentError' || state === 'consentUnavailable') return 'accountLoading';
  if (state === 'consentPending') return contentAvailable ? 'consentPending' : 'consentBlocked';
  if (state === 'riskLoading' || state === 'riskError') return 'consentVerified';
  if (state === 'readyForRiskAssessment') {
    if (risk.status === 'submitting') return 'riskSubmitting';
    if (risk.status === 'uncertain') return 'riskUncertain';
    if (risk.questionnaire === 'loading') return 'questionnaireLoading';
    return 'riskIncomplete';
  }
  if (state === 'readyForApplication') {
    if (application.status === 'submitting') return 'applicationSubmitting';
    if (application.status === 'uncertain') return 'applicationUncertain';
    return 'applicationReview';
  }
  if (state === 'applicationPending') return 'applicationPending';
  return 'accountConfirmed'; // accountPending: the server holds an APPROVED application
}

/**
 * True only when the SERVER confirmed there is no account: the Beranda's accounts read has loaded and is empty (an error, a read still on the wire and a list with an account are all "not confirmed").
 * Used by the route of /app to send the customer to /onboarding (D-05); it never guesses from storage, a flag or the mock.
 * @param {{ positions?: { status?: string, reason?: string } }} sections what useDashboardData returns
 */
export const accountsConfirmedEmpty = (sections) => sections?.positions?.status === 'empty' && sections.positions.reason === 'noAccount';

export const STEPS = Object.freeze([
  Object.freeze({ id: 'terms' }),
  Object.freeze({ id: 'risk' }),
  Object.freeze({ id: 'application' }),
  Object.freeze({ id: 'activation' }), // their words: step.<id> of messages.js
]);

/**
 * The status line of each step for a server-derived state. `activated` is true while the activation screen is shown right after this session confirmed the account (the server then lists the account, but the screen keeps the activation step).
 * @param {string} state
 * @param {{ activated?: boolean }} [options]
 */
export function describeSteps(state, { activated = false } = {}, language = 'id') {
  const say = wordsOf(language);
  const termsDone = !['sessionUnavailable', 'accountLoading', 'accountError', 'consentLoading', 'consentError', 'consentUnavailable', 'consentPending'].includes(state);
  const riskDone = ['readyForApplication', 'applicationPending', 'accountPending'].includes(state) || activated;
  const riskNow = ['riskLoading', 'riskError', 'readyForRiskAssessment'].includes(state);
  const applicationDone = state === 'accountPending' || activated;
  const applicationNow = state === 'readyForApplication' || state === 'applicationPending';
  const done = (text = say('step.done')) => ({ status: 'done', text });
  const current = (text = say('step.current')) => ({ status: 'current', text });
  const todo = (text = say('step.todo')) => ({ status: 'todo', text });
  const step = (index) => ({ ...STEPS[index], label: say(`step.${STEPS[index].id}`) });
  return [
    { ...step(0), ...(termsDone ? done() : current()) },
    { ...step(1), ...(riskDone ? done() : riskNow ? current() : todo()) },
    { ...step(2), ...(applicationDone ? done() : applicationNow ? current() : todo()) },
    { ...step(3), ...(activated ? current(say('step.active')) : state === 'accountPending' ? current(say('step.waitAccount')) : todo()) },
  ];
}

const STANDING_TONE = Object.freeze({ NO_DECISION: 'menunggu', OUTDATED: 'menunggu', DECLINED: 'netral', ACCEPTED: 'aktif', GRANTED: 'aktif', REVOKED: 'netral' });

/** What the screen says of the terms policy the SERVER listed: its version, when it was published and the customer's standing. Only fields of the contract. */
export function describeTerms(terms, language = 'id') {
  const known = Object.hasOwn(STANDING_TONE, terms.status ?? '');
  const standing = { tone: known ? STANDING_TONE[terms.status] : 'netral', label: wordsOf(language)(known ? `standing.${terms.status}` : 'standing.unknown') };
  return {
    version: terms.version,
    publishedAt: terms.publishedAt,
    standingTone: standing.tone,
    standingLabel: standing.label,
    permitted: terms.permitted === true,
    outdated: terms.status === 'OUTDATED',
    canAccept: Array.isArray(terms.allowedActions) && terms.allowedActions.includes('ACCEPT'),
    decidedAt: terms.lastDecision?.decidedAt ?? null,
  };
}

/** The error text of a failed read, for the page (the server's text is never shown). */
export const describeReadError = describeSectionError;

/** The text of a recorded decision's failure. Definite refusals only; an uncertain outcome is worded by the hook. */
export function describeAcceptError(error, language = 'id') {
  const code = typeof error?.code === 'string' ? error.code : '';
  const say = wordsOf(language);
  if (error?.status === 409 && code === 'POLICY_VERSION_OUTDATED') return say('accept.outdated');
  if (error?.status === 404 && code === 'POLICY_NOT_FOUND') return say('accept.notFound');
  if (error?.status === 400) return say('accept.400');
  if (error?.status === 401 || error?.status === 403) return say('accept.session');
  if (error?.status === 429) return say('tooMany');
  if (error?.status >= 500) return say('accept.5xx');
  return say('accept.failed');
}
