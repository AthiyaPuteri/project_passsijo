import { ErrorState, InlineNotice, LoadingState } from '../../components/index.js';
import { ActivationStep } from './ActivationStep.jsx';
import { ApplicationStep } from './ApplicationStep.jsx';
import { ConsentStep } from './ConsentStep.jsx';
import { OnboardingStepper } from './OnboardingStepper.jsx';
import { RiskStep } from './RiskStep.jsx';
import { describeEligibility } from './applicationModel.js';
import { describeSteps, describeTerms } from './onboardingModel.js';

/**
 * "Siapkan akun simulasi" (page; prototype s9-s13): the steps on the left, the current step on the right. Every state of the server-derived onboarding (onboardingModel.js) has its own text and its own step: loading, a failed read (never "no account"), no terms
 * listed, terms to decide (the acceptance stays disabled while the legal text does not exist), the risk questionnaire, the application, an application the server has not decided, an approved application whose account is not readable yet, and the activation.
 * It only draws; the route gives it the state, the hooks' results and the actions, and a customer who already has an account is moved away by the route before this is drawn (unless the account was confirmed in this session: then the activation is shown).
 *
 * @param {object} props
 * @param {ReturnType<typeof import('./useOnboardingState.js').useOnboardingState>} props.onboarding
 * @param {{ title: string, text: string } | null} props.content authoritative terms text or null
 * @param {object} props.consent @param {object} props.risk @param {object} props.application the results of useConsentAcceptance, useRiskAssessment and useApplicationSubmission
 * @param {{ status: string, cash: object | null, refresh: () => void }} props.cash the cash of the confirmed account (useActivationCash)
 * @param {() => void} props.onOpenDashboard
 */
export function OnboardingPage({ onboarding, content, consent, risk, application, cash, onOpenDashboard }) {
  const activated = application.status === 'confirmed' && application.outcome?.account != null;
  const { state } = onboarding;
  const afterTerms = ['riskLoading', 'riskError', 'readyForRiskAssessment', 'readyForApplication', 'applicationPending', 'accountPending', 'existingAccount'].includes(state);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
      <aside aria-label="Kemajuan persiapan" className="flex flex-col gap-4">
        <h1 className="text-section text-ink">Siapkan akun simulasi</h1>
        <p className="text-body text-ink-2">Empat langkah singkat. Persetujuan dan hasil yang sudah tercatat di server tidak diminta lagi, jadi Anda bisa berhenti dan melanjutkan nanti. Jawaban yang belum dikirim hanya ada di layar.</p>
        <OnboardingStepper steps={describeSteps(state, { activated })} />
      </aside>
      <div className="flex min-w-0 flex-col gap-4">
        {afterTerms && consent.notice && !activated ? <InlineNotice tone={consent.notice.tone} onDismiss={consent.dismissNotice}>{consent.notice.text}</InlineNotice> : null}
        {renderStep({ onboarding, content, consent, risk, application, cash, activated, onOpenDashboard })}
      </div>
    </div>
  );
}

function renderStep({ onboarding, content, consent, risk, application, cash, activated, onOpenDashboard }) {
  const { state } = onboarding;
  if (activated) {
    return <ActivationStep mode="activated" application={application.outcome.application} account={application.outcome.account} cash={cash} notice={null} onRecheck={application.recheck} onOpenDashboard={onOpenDashboard} />;
  }
  if (state === 'accountLoading' || state === 'consentLoading') return <LoadingState label="Memeriksa akun dan ketentuan Anda…" />;
  if (state === 'riskLoading') return <LoadingState label="Memeriksa profil risiko dan pengajuan Anda…" />;
  if (state === 'existingAccount') return <LoadingState label="Akun simulasi Anda sudah ada. Membuka Beranda…" />;
  if (state === 'accountError' || state === 'consentError' || state === 'riskError') {
    const error = state === 'accountError' ? onboarding.accountError : state === 'consentError' ? onboarding.consentError : onboarding.riskError;
    return (
      <ErrorState
        title="Langkah persiapan tidak dapat dimuat"
        message={onboarding.errorMessage ?? 'Terjadi kesalahan. Coba lagi sebentar lagi.'}
        requestId={error?.requestId ?? null}
        onRetry={state === 'accountError' ? onboarding.refreshAccounts : state === 'consentError' ? onboarding.refreshConsents : onboarding.refreshJourney}
        retrying={onboarding.retrying}
      />
    );
  }
  if (state === 'sessionUnavailable') return <ErrorState title="Sesi tidak tersedia" message="Sesi Anda belum dapat dipakai untuk langkah ini. Muat ulang halaman, atau masuk lagi." />;
  if (state === 'consentUnavailable') {
    return (
      <section aria-labelledby="ketentuan-tidak-ada" className="rounded-[40px] border border-line bg-panel p-6 sm:p-10">
        <h2 id="ketentuan-tidak-ada" className="text-section text-ink">Ketentuan belum dapat ditampilkan</h2>
        <InlineNotice className="mt-4" tone="info">Server tidak mengirim ketentuan yang perlu Anda setujui, jadi langkah ini belum bisa dilanjutkan. Tidak ada keputusan yang dicatat.</InlineNotice>
      </section>
    );
  }
  if (state === 'readyForRiskAssessment') {
    return (
      <RiskStep
        questionnaireStatus={risk.questionnaireStatus}
        errorMessage={risk.questionnaireErrorMessage}
        onReload={risk.reloadQuestionnaire}
        questionnaire={risk.questionnaire}
        questions={risk.questions}
        answers={risk.answers}
        index={risk.index}
        status={risk.status}
        notice={risk.notice}
        attention={risk.attention}
        expired={onboarding.riskExpired}
        onChoose={risk.choose}
        onGoTo={risk.goTo}
        onSubmit={risk.submit}
        onRecheck={risk.recheck}
        onDismissNotice={risk.dismissNotice}
      />
    );
  }
  if (state === 'readyForApplication') {
    const eligibility = describeEligibility({ terms: onboarding.terms, assessment: onboarding.assessment, hasAccount: false, sessionValid: true, status: application.status });
    return (
      <ApplicationStep
        terms={describeTerms(onboarding.terms)}
        assessment={onboarding.assessment}
        eligibility={eligibility}
        status={application.status}
        notice={application.notice}
        lastApplication={onboarding.application}
        onSubmit={({ accountLabel }) => application.submit({ accountLabel, allowed: eligibility.allowed })}
        onRecheck={application.recheck}
        onDismissNotice={application.dismissNotice}
      />
    );
  }
  if (state === 'applicationPending') return <ActivationStep mode="pending" application={onboarding.application} account={null} cash={cash} notice={application.notice} onRecheck={application.recheck} onOpenDashboard={onOpenDashboard} />;
  if (state === 'accountPending') return <ActivationStep mode="accountPending" application={onboarding.application} account={null} cash={cash} notice={application.notice} onRecheck={application.recheck} onOpenDashboard={onOpenDashboard} />;
  return (
    <ConsentStep
      terms={describeTerms(onboarding.terms)}
      content={content}
      busy={consent.busy}
      notice={consent.notice}
      onAccept={consent.accept}
      onRecheck={consent.recheck}
      onDismissNotice={consent.dismissNotice}
    />
  );
}
