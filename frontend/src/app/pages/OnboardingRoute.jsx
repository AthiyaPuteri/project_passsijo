import { useCallback } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { OnboardingPage } from '../../features/onboarding/OnboardingPage.jsx';
import { getTermsContent } from '../../features/onboarding/termsContent.js';
import { useActivationCash } from '../../features/onboarding/useActivationCash.js';
import { useApplicationSubmission } from '../../features/onboarding/useApplicationSubmission.js';
import { useConsentAcceptance } from '../../features/onboarding/useConsentAcceptance.js';
import { useOnboardingState } from '../../features/onboarding/useOnboardingState.js';
import { useRiskAssessment } from '../../features/onboarding/useRiskAssessment.js';

/**
 * Route element of /onboarding (Batch 18c, extended in 18d): the setup with the server behind it. The guard around it (RequireSession area="customer") already keeps anonymous visitors and staff out. The state comes from the server only (GET /accounts, GET /me/consents,
 * then GET /risk-assessments and GET /applications): a customer who already has an account goes to /app (replace), EXCEPT right after this session confirmed the account, when the activation screen is shown and "Buka Beranda" goes on. No loop: /app sends a
 * customer here only when the server confirmed there is NO account, and this sends them away only when the server lists one.
 * The terms text is `getTermsContent()`: null until authoritative text exists, which keeps the acceptance disabled (D-04); the risk and application steps are reached only when the SERVER reports the terms accepted.
 */
export function OnboardingRoute() {
  const navigate = useNavigate();
  const onboarding = useOnboardingState();
  const content = getTermsContent();
  const consent = useConsentAcceptance({ terms: onboarding.terms, contentAvailable: content !== null, refresh: onboarding.refreshConsents });
  const risk = useRiskAssessment({ enabled: onboarding.state === 'readyForRiskAssessment', refresh: onboarding.refreshJourney });
  const application = useApplicationSubmission({ refresh: onboarding.refreshJourney });
  const account = application.status === 'confirmed' ? application.outcome?.account ?? null : null;
  const cash = useActivationCash(account?.activeRun ? { accountId: account.accountId, paperRunId: account.activeRun.paperRunId } : null);
  const openDashboard = useCallback(() => navigate('/app', { replace: true }), [navigate]);

  if (onboarding.state === 'existingAccount' && application.status !== 'confirmed') return <Navigate to="/app" replace />;
  return <OnboardingPage onboarding={onboarding} content={content} consent={consent} risk={risk} application={application} cash={cash} onOpenDashboard={openDashboard} />;
}
