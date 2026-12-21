import { normalizeAccounts, normalizeCash } from '../utils/dashboardContract.js';
import { normalizeApplications, normalizeRiskAssessments, normalizeRiskQuestionnaire } from '../utils/onboardingContract.js';
import { normalizeConsents } from '../utils/settingsContract.js';
import { AppError, ERROR_CODES } from './appError.js';

/**
 * The READ service of the onboarding (Batch 18c, extended in 18d), on the read transport: it can not write.
 *   listAccounts   GET /accounts     the customer's paper accounts (an empty list = none yet); the ONLY source of "has an account" (there is no `onboardingCompleted` field)
 *   listConsents   GET /me/consents  every current policy with the customer's standing (policyId, version, status, permitted, allowedActions, lastDecision); `textUri` and `textSha256` are not kept
 *   getRiskQuestionnaire   GET /risk-questionnaire   the questions and options as the SERVER gives them (no points; the server scores)
 *   listRiskAssessments    GET /risk-assessments     my results, newest first (CURRENT, EXPIRED or SUPERSEDED)
 *   listApplications       GET /applications         my account applications, newest first
 *   getCash                GET /accounts/{id}/cash   the cash of the run (the only source of the balance shown after activation)
 * An answer that is not what the contract promises is INVALID_RESPONSE. Nothing is kept here.
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport the read transport (services/readTransport.js)
 */
export function createOnboardingApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createOnboardingApi needs a read transport.');
  const read = async (path, normalize, { signal } = {}) => {
    const { data } = await transport.get(path, { signal });
    try {
      return normalize(data);
    } catch (cause) {
      throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
    }
  };
  return Object.freeze({
    listAccounts: (options) => read('/accounts', normalizeAccounts, options),
    listConsents: (options) => read('/me/consents', normalizeConsents, options),
    getRiskQuestionnaire: (options) => read('/risk-questionnaire', normalizeRiskQuestionnaire, options),
    listRiskAssessments: (options) => read('/risk-assessments', normalizeRiskAssessments, options),
    listApplications: (options) => read('/applications', normalizeApplications, options),
    getCash: async ({ accountId, paperRunId, signal } = {}) => {
      if (!Number.isInteger(accountId) || accountId < 1) throw new AppError('accountId is required.', { code: ERROR_CODES.INVALID_REQUEST });
      const query = Number.isInteger(paperRunId) && paperRunId >= 1 ? { paperRunId } : undefined;
      const { data } = await transport.get(`/accounts/${accountId}/cash`, { signal, query });
      try {
        return normalizeCash(data);
      } catch (cause) {
        throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
      }
    },
  });
}
