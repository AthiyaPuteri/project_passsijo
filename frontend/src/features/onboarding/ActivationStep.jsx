import { useId } from 'react';
import { Button, DetailRow, ErrorState, InlineNotice, LoadingState, MoneyText, StatusBadge, Timestamp } from '../../components/index.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { ONBOARDING_MESSAGES } from './messages.js';
import { describeApplicationStatus } from './applicationModel.js';

/**
 * Step 4 of the onboarding (organism; prototype s13), drawn only from what the SERVER confirmed:
 *   mode 'activated'       the application is APPROVED and its account was read from GET /accounts: "Akun simulasi Anda aktif", the account name, the run number the account gives (`activeRun.runNumber`, never the internal run id), and the cash read from
 *                          GET /accounts/{id}/cash. If the cash could not be read it says so (with "Periksa lagi"), and an account with no active run (nothing to read the cash of) says that; it never shows a default or a figure from the design.
 *   mode 'pending'         the server holds the application but has not decided it: its status in words; NOT approved, NO account.
 *   mode 'accountPending'  the server says APPROVED but the account is not readable yet: a verification state, not "active".
 * "Buka Beranda" is the only way on, and it is offered only in 'activated'.
 *
 * @param {object} props
 * @param {'activated' | 'pending' | 'accountPending'} props.mode
 * @param {{ status: string, applicationNumber?: string } | null} props.application
 * @param {{ label: string, activeRun: { runNumber: number | null } | null } | null} props.account
 * @param {{ status: 'idle' | 'loading' | 'error' | 'ready', cash: { settledCash: string, buyingPower: string, asOf: string } | null, refresh: () => void }} props.cash
 * @param {{ tone: string, recheck: boolean, text: string } | null} props.notice
 * @param {() => void} props.onRecheck @param {() => void} props.onOpenDashboard
 */
export function ActivationStep({ mode, application, account, cash, notice, onRecheck, onOpenDashboard }) {
  const headingId = useId();
  const t = useT(ONBOARDING_MESSAGES);
  const language = useLanguage();
  if (mode === 'activated' && account !== null) {
    return (
      <section aria-labelledby={headingId} className="mo-enter rounded-card border border-line bg-panel p-6 sm:p-10">
        <StatusBadge tone="aktif">{t('activate.badge')}</StatusBadge>
        <h2 id={headingId} className="mt-3 text-section text-ink">{t('activate.title')}</h2>
        <p className="mt-2 text-body text-ink-2">{t('activate.lead')}</p>
        <dl className="mt-6 flex flex-col gap-3 rounded-md bg-bg px-4 py-4">
          <DetailRow label={t('activate.name')}><span className="break-all">{account.label}</span></DetailRow>
          {account.activeRun?.runNumber ? <DetailRow label={t('activate.run')}>{t('activate.runNo', { n: account.activeRun.runNumber })}</DetailRow> : null}
        </dl>
        <div className="mt-4 rounded-md bg-bg px-4 py-4">
          <p className="text-label text-ink-2">{t('activate.cash')}</p>
          {cash.status === 'ready' ? (
            <>
              <MoneyText value={cash.cash.buyingPower} size="display" className="max-w-full whitespace-normal! break-all sm:whitespace-nowrap! sm:break-normal" />
              <p className="text-label text-ink-2">{t('activate.virtual')}<Timestamp value={cash.cash.asOf} />.</p>
            </>
          ) : cash.status === 'error' ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-body text-ink">{t('activate.cashError')}</p>
              <Button variant="link" onClick={cash.refresh}>{t('recheck')}</Button>
            </div>
          ) : cash.status === 'idle' ? (
            <p className="text-body text-ink">{t('activate.noRun')}</p>
          ) : (
            <LoadingState embedded label={t('activate.cashLoading')} />
          )}
        </div>
        <div className="mt-6">
          <Button onClick={onOpenDashboard}>{t('activate.home')}</Button>
        </div>
      </section>
    );
  }
  if (mode === 'pending') {
    return (
      <section aria-labelledby={headingId} className="mo-enter rounded-card border border-line bg-panel p-6 sm:p-10">
        <StatusBadge tone="menunggu">{describeApplicationStatus(application?.status, language)}</StatusBadge>
        <h2 id={headingId} className="mt-3 text-section text-ink">{t('pending.title')}</h2>
        <p className="mt-2 text-body text-ink-2">{t('pending.lead')}</p>
        {application?.applicationNumber ? <dl className="mt-4"><DetailRow label={t('pending.number')}>{application.applicationNumber}</DetailRow></dl> : null}
        {notice ? <InlineNotice className="mt-4" tone={notice.tone} action={notice.recheck ? { label: t('recheck'), onClick: onRecheck } : undefined}>{notice.text}</InlineNotice> : null}
        {!notice ? <div className="mt-4"><Button variant="secondary" onClick={onRecheck}>{t('recheck')}</Button></div> : null}
      </section>
    );
  }
  return (
    <section aria-labelledby={headingId} className="mo-enter rounded-card border border-line bg-panel p-6 sm:p-10">
      <h2 id={headingId} className="text-section text-ink">{t('approved.title')}</h2>
      <p className="mt-2 text-body text-ink-2">{t('approved.lead')}</p>
      {notice ? <InlineNotice className="mt-4" tone={notice.tone} action={notice.recheck ? { label: t('recheck'), onClick: onRecheck } : undefined}>{notice.text}</InlineNotice> : <div className="mt-4"><Button variant="secondary" onClick={onRecheck}>{t('recheck')}</Button></div>}
    </section>
  );
}
