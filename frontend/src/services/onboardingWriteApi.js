import { PENDING_APPLICATION_STATUSES, currentAssessmentOf, isIdempotencyKey, sameAnswers } from '../utils/onboardingContract.js';
import { AppError, ERROR_CODES } from './appError.js';

const TERMS = 'TERMS_ACCEPTANCE';

/**
 * The onboarding write operations of Batch 18c as functions, on the onboarding write transport (onboardingWriteTransport.js) and ONE read that is given to it. Every function needs the `generation` the screen started under.
 * There is no screen in this file: the consent step calls it through a hook, and only when authoritative terms content exists (see features/onboarding/termsContent.js).
 *
 *   acceptTerms   POST /me/consents { TERMS_ACCEPTANCE, version, ACCEPT }, then a READ-BACK of GET /me/consents
 *   checkTerms    the READ-BACK alone (the "Periksa lagi" of an unclear outcome): it sends nothing
 *
 * `version` must be the version of the policy the customer was shown; it is never taken from anywhere else. Nothing is sent twice by this file, and it does not touch the authentication state. A "recorded" result needs the SERVER's own
 * list to say so (permitted, with this decision on this version); the POST's answer alone is not enough, and a POST that timed out is never read as a failure.
 *
 * @param {object} options
 * @param {{ request: Function, isCurrent: (generation: number) => boolean }} options.writeTransport
 * @param {(options?: { signal?: AbortSignal }) => Promise<Array<object>>} options.listConsents GET /me/consents (onboardingApi.listConsents)
 * @param {Function} [options.listRiskAssessments] GET /risk-assessments (onboardingApi.listRiskAssessments), the read-back of the risk write
 * @param {Function} [options.listApplications] GET /applications (onboardingApi.listApplications), the reconciliation of the application write
 * @param {Function} [options.listAccounts] GET /accounts (onboardingApi.listAccounts), the reconciliation of the application write
 */
export function createOnboardingWriteApi({ writeTransport, listConsents, listRiskAssessments, listApplications, listAccounts } = {}) {
  if (!writeTransport || typeof writeTransport.request !== 'function' || typeof writeTransport.isCurrent !== 'function') throw new TypeError('createOnboardingWriteApi needs the write transport.');
  if (typeof listConsents !== 'function') throw new TypeError('createOnboardingWriteApi needs listConsents.');
  if (typeof listRiskAssessments !== 'function' || typeof listApplications !== 'function' || typeof listAccounts !== 'function') throw new TypeError('createOnboardingWriteApi needs listRiskAssessments, listApplications and listAccounts.');

  const refuse = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
  const stale = () => new AppError('The session changed while the request was running.', { code: ERROR_CODES.REQUEST_ABORTED });
  const sameSession = (generation) => {
    if (!writeTransport.isCurrent(generation)) throw stale();
  };
  const termsIn = (consents) => consents.find((item) => item.purposeCode === TERMS) ?? null;
  const showsDecision = (terms, version) => terms !== null && terms.permitted === true && terms.version === version && terms.lastDecision?.action === 'ACCEPT' && terms.lastDecision.version === version;

  async function readBack({ generation, signal }) {
    const consents = await listConsents(signal === undefined ? {} : { signal });
    sameSession(generation);
    return termsIn(consents);
  }

  async function readApplications({ generation, signal }) {
    const options = signal === undefined ? {} : { signal };
    const [applications, accounts] = await Promise.all([listApplications(options), listAccounts(options)]);
    sameSession(generation);
    return { applications, accounts };
  }

  /** What the SERVER's lists say about one application. */
  function settle(application, accounts) {
    const account = application.accountId === null ? null : accounts.find((item) => item.accountId === application.accountId) ?? null;
    if (application.status === 'APPROVED') {
      return account === null ? { outcome: 'account-pending', verified: false, application, account: null } : { outcome: 'confirmed', verified: true, application, account };
    }
    if (PENDING_APPLICATION_STATUSES.includes(application.status)) return { outcome: 'pending', verified: false, application, account: null };
    return { outcome: 'not-approved', verified: false, application, account: null };
  }

  return Object.freeze({
    /**
     * Result `outcome`:
     *   'recorded'                   the POST was answered and the READ-BACK shows the decision on this version
     *   'recorded-after-uncertain'   the POST's outcome was uncertain (timeout, lost connection, 502/504, unreadable answer) and the READ-BACK shows the decision; `verified` is true
     *   'recorded-unverified'        the POST was answered but the read-back could not be done: the answer says so, the server's list was not seen (`verified` false)
     *   'mismatch'                   the POST was answered but the READ-BACK does not show the decision (another version, or none): never "done"; `consent` is what the server lists now
     * Anything else throws and nothing is repeated: a definite refusal (400, 404, 409 POLICY_VERSION_OUTDATED, 401...) is rethrown as it is; an uncertain outcome that the read-back does not explain is rethrown with
     * `outcomeUncertain` still true (the caller says "not sure" and offers checkTerms, never "failed" or "done").
     * @returns {Promise<{ outcome: string, verified: boolean, consent: object | null }>}
     */
    async acceptTerms({ version, generation, signal } = {}) {
      if (!Number.isInteger(version) || version < 1) throw refuse('A decision needs the version of the policy that was shown.');
      let answer = null;
      let uncertain = null;
      try {
        answer = await writeTransport.request('POST', '/me/consents', {
          body: { purposeCode: TERMS, version, action: 'ACCEPT' }, generation, ...(signal === undefined ? {} : { signal }),
        });
      } catch (error) {
        if (!(error instanceof AppError) || error.outcomeUncertain !== true || error.code === ERROR_CODES.REQUEST_ABORTED) throw error;
        uncertain = error;
      }
      sameSession(generation);

      let terms;
      try {
        terms = await readBack({ generation, signal });
      } catch (error) {
        if (error?.code === ERROR_CODES.REQUEST_ABORTED) throw error;
        if (uncertain) throw uncertain; // the write and the read both failed: the outcome stays unknown
        return { outcome: 'recorded-unverified', verified: false, consent: answer.data };
      }
      if (showsDecision(terms, version)) return { outcome: uncertain ? 'recorded-after-uncertain' : 'recorded', verified: true, consent: terms };
      if (uncertain) throw uncertain; // the list does not show it: neither done nor failed
      return { outcome: 'mismatch', verified: false, consent: terms };
    },

    /** READ only: what the server lists for the terms now. @returns {Promise<{ consent: object | null }>} */
    async checkTerms({ generation, signal } = {}) {
      if (!Number.isInteger(generation)) throw refuse('A check needs the authentication generation it started under.');
      return { consent: await readBack({ generation, signal }) };
    },

    /**
     * POST /risk-assessments, then a READ-BACK of GET /risk-assessments (Batch 18d). `questionnaireVersion` and `answers` are exactly what the screen showed and the customer chose; the SERVER scores them (nothing is scored here).
     * Result `outcome`:
     *   'recorded'                  the POST was answered (201 new, or 200 the same answers are already my current result) and the READ-BACK shows a CURRENT result with these answers on this version
     *   'recorded-after-uncertain'  the POST's outcome was uncertain and the READ-BACK shows such a result (`verified` true)
     *   'recorded-unverified'       the POST was answered but the read-back could not be done (`verified` false)
     *   'mismatch'                  the POST was answered but the READ-BACK shows no current result with these answers: never "done"
     * A definite refusal (400, 403, 409 QUESTIONNAIRE_OUTDATED...) is rethrown as it is; an uncertain outcome the read-back does not explain is rethrown with `outcomeUncertain` still true. Nothing is sent twice.
     * @returns {Promise<{ outcome: string, verified: boolean, assessment: object | null }>}
     */
    async submitRiskAssessment({ questionnaireVersion, answers, generation, signal } = {}) {
      let answer = null;
      let uncertain = null;
      try {
        answer = await writeTransport.request('POST', '/risk-assessments', { body: { questionnaireVersion, answers }, generation, ...(signal === undefined ? {} : { signal }) });
      } catch (error) {
        if (!(error instanceof AppError) || error.outcomeUncertain !== true || error.code === ERROR_CODES.REQUEST_ABORTED) throw error;
        uncertain = error;
      }
      sameSession(generation);
      let list;
      try {
        list = await listRiskAssessments(signal === undefined ? {} : { signal });
      } catch (error) {
        if (error?.code === ERROR_CODES.REQUEST_ABORTED) throw error;
        if (uncertain) throw uncertain;
        return { outcome: 'recorded-unverified', verified: false, assessment: answer.data };
      }
      sameSession(generation);
      const current = currentAssessmentOf(list);
      const shows = current !== null && current.questionnaireVersion === questionnaireVersion && sameAnswers(current.answers, answers);
      if (shows) return { outcome: uncertain ? 'recorded-after-uncertain' : 'recorded', verified: true, assessment: current };
      if (uncertain) throw uncertain;
      return { outcome: 'mismatch', verified: false, assessment: current };
    },

    /** READ only: my risk results now. @returns {Promise<{ assessments: object[] }>} */
    async checkRiskAssessment({ generation, signal } = {}) {
      if (!Number.isInteger(generation)) throw refuse('A check needs the authentication generation it started under.');
      const assessments = await listRiskAssessments(signal === undefined ? {} : { signal });
      sameSession(generation);
      return { assessments };
    },

    /**
     * POST /applications with ONE Idempotency-Key (made once for this intent by the caller; never made, changed or replaced here), then a RECONCILIATION by reading GET /applications and GET /accounts. Nothing is sent twice by this file.
     * Result `outcome`:
     *   'confirmed'                the POST was answered and the server's lists show the application APPROVED with a readable account (`verified` true)
     *   'confirmed-after-uncertain' the POST's outcome was uncertain and the server's lists show it (`verified` true)
     *   'account-pending'          the application is APPROVED but its account is not readable yet (`verified` false)
     *   'pending'                  the server has the application but has not decided it (a status of PENDING_APPLICATION_STATUSES): NOT approved, no account is claimed
     *   'not-approved'             the server decided it is REJECTED or WITHDRAWN
     *   'created-unverified'       the POST was answered but the lists could not be read (`verified` false): what the answer says, nothing more
     *   'mismatch'                 the POST was answered but the lists do not show that application
     * A definite refusal (403 TERMS_NOT_ACCEPTED / RISK_PROFILE_*, 409 ACCOUNT_ALREADY_EXISTS / IDEMPOTENCY_KEY_REUSED, 400...) is rethrown as it is. An uncertain outcome that the lists do not explain is rethrown with `outcomeUncertain` still true.
     * @returns {Promise<{ outcome: string, verified: boolean, application: object | null, account: object | null }>}
     */
    async submitApplication({ accountLabel, idempotencyKey, generation, signal } = {}) {
      if (!isIdempotencyKey(idempotencyKey)) throw refuse('An application needs the Idempotency-Key of its intent.');
      let answer = null;
      let uncertain = null;
      try {
        answer = await writeTransport.request('POST', '/applications', {
          body: accountLabel === undefined ? {} : { accountLabel }, idempotencyKey, generation, ...(signal === undefined ? {} : { signal }),
        });
      } catch (error) {
        if (!(error instanceof AppError) || error.outcomeUncertain !== true || error.code === ERROR_CODES.REQUEST_ABORTED) throw error;
        uncertain = error;
      }
      sameSession(generation);
      let snapshot;
      try {
        snapshot = await readApplications({ generation, signal });
      } catch (error) {
        if (error?.code === ERROR_CODES.REQUEST_ABORTED) throw error;
        if (uncertain) throw uncertain;
        return { outcome: 'created-unverified', verified: false, application: answer.data, account: answer.data.account };
      }
      const wanted = answer === null ? null : answer.data.applicationId;
      const found = wanted === null ? snapshot.applications.find((item) => item.status !== 'WITHDRAWN' && item.status !== 'REJECTED') ?? null : snapshot.applications.find((item) => item.applicationId === wanted) ?? null;
      if (found === null) {
        if (uncertain) throw uncertain;
        return { outcome: 'mismatch', verified: false, application: null, account: null };
      }
      const outcome = settle(found, snapshot.accounts);
      return { ...outcome, outcome: uncertain && outcome.verified ? 'confirmed-after-uncertain' : outcome.outcome };
    },

    /** READ only: my applications and my accounts now (the "Periksa lagi" of an application whose outcome is not clear). It sends nothing. */
    async checkApplication({ generation, signal } = {}) {
      if (!Number.isInteger(generation)) throw refuse('A check needs the authentication generation it started under.');
      const snapshot = await readApplications({ generation, signal });
      const newest = snapshot.applications[0] ?? null;
      return { ...snapshot, ...(newest === null ? { outcome: 'none', verified: false, application: null, account: snapshot.accounts[0] ?? null } : settle(newest, snapshot.accounts)) };
    },
  });
}
