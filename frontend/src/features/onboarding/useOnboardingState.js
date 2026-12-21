import { useCallback, useMemo } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getOnboardingApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeReadError, deriveOnboardingState, termsPolicyOf } from './onboardingModel.js';

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

function toView(read) {
  if (read.error && !read.hasLoaded) return { status: 'error', data: null, error: read.error };
  if (!read.hasLoaded) return { status: 'loading', data: null, error: null };
  return { status: 'ready', data: read.data, error: null };
}

/**
 * The onboarding state of the signed-in customer, derived from what the SERVER says (D-06): GET /accounts; while there is no account, GET /me/consents; once the terms are accepted, GET /risk-assessments and GET /applications (Batch 18d). Both reads are keyed by the authentication generation, so
 * nothing of another session is ever shown, and nothing is kept in a store or in the browser. A failed read is an error, never "no account". No polling; `refreshConsents` and `refreshAccounts` are the only ways to ask again.
 *
 * @returns {{ state: string, terms: object | null, consentCompleted: boolean, assessment: object | null, riskExpired: boolean, application: object | null, accountError: unknown, consentError: unknown, errorMessage: string | null, accounts: object[] | null, refreshAccounts: () => Promise<void>, refreshConsents: () => Promise<void>, refreshJourney: () => Promise<void>, retrying: boolean }}
 */
export function useOnboardingState() {
  const api = getOnboardingApi();
  const authenticated = useAuthStore((state) => state.status === 'authenticated' && state.user?.role === 'CUSTOMER');
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const accounts = useReadResource(({ signal }) => api.listAccounts({ signal }), { enabled: authenticated, key: 'onboarding:accounts', context: authContext, getContext: authContextNow });
  const noAccount = accounts.hasLoaded && Array.isArray(accounts.data) && accounts.data.length === 0;
  const consents = useReadResource(({ signal }) => api.listConsents({ signal }), { enabled: authenticated && noAccount, key: 'onboarding:consents', context: authContext, getContext: authContextNow });

  const terms = consents.hasLoaded ? termsPolicyOf(consents.data) : null;
  const afterTerms = authenticated && noAccount && terms !== null && terms.permitted === true;
  const assessments = useReadResource(({ signal }) => api.listRiskAssessments({ signal }), { enabled: afterTerms, key: 'onboarding:assessments', context: authContext, getContext: authContextNow });
  const applications = useReadResource(({ signal }) => api.listApplications({ signal }), { enabled: afterTerms, key: 'onboarding:applications', context: authContext, getContext: authContextNow });
  const { refresh: refreshAssessments } = assessments;
  const { refresh: refreshApplications } = applications;
  const { refresh: refreshAccounts } = accounts;
  const refreshJourney = useCallback(() => Promise.all([refreshAssessments(), refreshApplications(), refreshAccounts()]).then(() => undefined), [refreshAssessments, refreshApplications, refreshAccounts]);

  return useMemo(() => {
    const derived = deriveOnboardingState({ authenticated, accounts: toView(accounts), consents: toView(consents), assessments: toView(assessments), applications: toView(applications) });
    const error = derived.state === 'accountError' ? accounts.error : derived.state === 'consentError' ? consents.error : derived.state === 'riskError' ? (assessments.error ?? applications.error) : null;
    return {
      ...derived,
      accounts: accounts.hasLoaded ? accounts.data : null,
      accountError: derived.state === 'accountError' ? accounts.error : null,
      consentError: derived.state === 'consentError' ? consents.error : null,
      errorMessage: error ? describeReadError(error) : null,
      riskError: derived.state === 'riskError' ? (assessments.error ?? applications.error) : null,
      refreshAccounts: accounts.refresh,
      refreshConsents: consents.refresh,
      refreshJourney,
      retrying: accounts.isLoading || consents.isLoading || assessments.isLoading || applications.isLoading,
    };
  }, [authenticated, accounts, consents, assessments, applications, refreshJourney]);
}
