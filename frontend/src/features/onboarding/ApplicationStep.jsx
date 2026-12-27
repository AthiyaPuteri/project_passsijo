import { useId, useState } from 'react';
import { Button, DetailRow, FormField, InlineNotice, TextInput, Timestamp } from '../../components/index.js';
import { ACCOUNT_LABEL_MAX } from '../../utils/onboardingContract.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { ONBOARDING_MESSAGES } from './messages.js';
import { describeApplicationStatus } from './applicationModel.js';
import { describeBand } from './riskModel.js';

/**
 * Step 3 of the onboarding: "Ajukan akun simulasi" (organism; prototype s12), limited to what the SERVER can confirm. It shows, as the server reported them: the terms (version), the risk profile (the band the server gave and until when it is valid) and the kind of
 * account. It does NOT show a starting balance: the amount is decided by the server's rules and is shown only after the account exists and its cash has been read (D-10). It never says the application is approved before the server confirms it.
 *
 * "Ajukan akun simulasi" is enabled only when the eligibility says so (consent verified, a CURRENT risk profile, no account, a valid session, nothing on the wire or unclear); otherwise the reason is written beside it. There is NO button that sends again:
 * when the outcome is unclear the notice offers "Periksa lagi", which only reads. The optional account name is the only input.
 *
 * @param {object} props
 * @param {ReturnType<typeof import('./onboardingModel.js').describeTerms>} props.terms
 * @param {{ riskBand: string, validUntil: string | null }} props.assessment
 * @param {{ allowed: boolean, reason: string | null }} props.eligibility
 * @param {'idle' | 'submitting' | 'uncertain' | 'confirmed' | 'pending'} props.status
 * @param {{ tone: string, recheck: boolean, text: string } | null} props.notice
 * @param {{ status: string } | null} [props.lastApplication] the newest application the server holds, if it is closed (rejected or withdrawn)
 * @param {(input: { accountLabel?: string }) => void} props.onSubmit @param {() => void} props.onRecheck @param {() => void} props.onDismissNotice
 */
export function ApplicationStep({ terms, assessment, eligibility, status, notice, lastApplication = null, onSubmit, onRecheck, onDismissNotice }) {
  const headingId = useId();
  const reasonId = useId();
  const [label, setLabel] = useState('');
  const t = useT(ONBOARDING_MESSAGES);
  const language = useLanguage();
  const sending = status === 'submitting';
  const tooLong = label.length > ACCOUNT_LABEL_MAX;
  const canSubmit = eligibility.allowed && !tooLong;
  const closed = lastApplication !== null && (lastApplication.status === 'REJECTED' || lastApplication.status === 'WITHDRAWN');

  return (
    <section aria-labelledby={headingId} className="mo-enter rounded-card border border-line bg-panel p-6 sm:p-10">
      <h2 id={headingId} className="text-section text-ink">{t('apply.title')}</h2>
      <p className="mt-2 text-body text-ink-2">{t('apply.lead')}</p>

      <dl className="mt-6 flex flex-col gap-3 rounded-md bg-bg px-4 py-4">
        <DetailRow label={t('apply.type')}>{t('apply.typeValue')}</DetailRow>
        <DetailRow label={t('apply.terms')}>{t('apply.termsValue', { version: terms.version })}</DetailRow>
        <DetailRow label={t('apply.risk')}>{describeBand(assessment.riskBand, language)}{assessment.validUntil ? <span className="font-normal text-ink-2">{t('apply.validUntil')}<Timestamp value={assessment.validUntil} /></span> : null}</DetailRow>
        <DetailRow label={t('apply.cash')}>{t('apply.cashValue')}</DetailRow>
      </dl>

      {closed ? <InlineNotice className="mt-4" tone="info">{t('apply.previous', { status: describeApplicationStatus(lastApplication.status, language).toLowerCase() })}</InlineNotice> : null}
      {notice ? (
        <InlineNotice className="mt-4" tone={notice.tone} action={notice.recheck ? { label: t('recheck'), onClick: onRecheck, disabled: sending } : undefined} onDismiss={notice.recheck ? undefined : onDismissNotice}>
          {notice.text}
        </InlineNotice>
      ) : null}

      <form
        noValidate
        className="mt-6 flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit && !sending) onSubmit(label.trim() === '' ? {} : { accountLabel: label });
        }}
      >
        <FormField label={t('apply.name')} error={tooLong ? t('apply.nameTooLong', { max: ACCOUNT_LABEL_MAX }) : undefined} hint={t('apply.nameHint')}>
          {(control) => <TextInput {...control} name="accountLabel" type="text" autoComplete="off" value={label} onChange={(event) => setLabel(event.target.value)} />}
        </FormField>
        <div className="flex flex-col gap-2">
          <div>
            <Button type="submit" loading={sending} loadingLabel={t('apply.applying')} disabled={!canSubmit} aria-describedby={canSubmit ? undefined : reasonId}>{t('apply.title')}</Button>
          </div>
          {!canSubmit && !sending ? <p id={reasonId} className="text-label text-ink-2">{tooLong ? t('apply.nameTooLong', { max: ACCOUNT_LABEL_MAX }) : eligibility.reason}</p> : null}
        </div>
      </form>
    </section>
  );
}
