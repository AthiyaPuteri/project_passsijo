import { useId } from 'react';
import { Button, DetailRow, ErrorState, InlineNotice, LoadingState, MoneyText, StatusBadge, Timestamp } from '../../components/index.js';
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
  if (mode === 'activated' && account !== null) {
    return (
      <section aria-labelledby={headingId} className="mo-enter rounded-[40px] border border-line bg-panel p-6 sm:p-10">
        <StatusBadge tone="aktif">Akun aktif</StatusBadge>
        <h2 id={headingId} className="mt-3 text-section text-ink">Akun simulasi Anda aktif</h2>
        <p className="mt-2 text-body text-ink-2">Server mengonfirmasi akun simulasi Anda. Semua saldo di dalamnya uang virtual.</p>
        <dl className="mt-6 flex flex-col gap-3 rounded-md bg-bg px-4 py-4">
          <DetailRow label="Nama akun"><span className="break-all">{account.label}</span></DetailRow>
          {account.activeRun?.runNumber ? <DetailRow label="Run">Run ke-{account.activeRun.runNumber}</DetailRow> : null}
        </dl>
        <div className="mt-4 rounded-md bg-bg px-4 py-4">
          <p className="text-label text-ink-2">Kas tersedia</p>
          {cash.status === 'ready' ? (
            <>
              <MoneyText value={cash.cash.buyingPower} size="display" className="max-w-full whitespace-normal! break-all sm:whitespace-nowrap! sm:break-normal" />
              <p className="text-label text-ink-2">Uang virtual. Per <Timestamp value={cash.cash.asOf} />.</p>
            </>
          ) : cash.status === 'error' ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-body text-ink">Kas belum dapat dibaca dari server.</p>
              <Button variant="link" onClick={cash.refresh}>Periksa lagi</Button>
            </div>
          ) : cash.status === 'idle' ? (
            <p className="text-body text-ink">Kas belum dapat dibaca: akun ini belum punya run aktif di server.</p>
          ) : (
            <LoadingState embedded label="Membaca kas dari server…" />
          )}
        </div>
        <div className="mt-6">
          <Button onClick={onOpenDashboard}>Buka Beranda</Button>
        </div>
      </section>
    );
  }
  if (mode === 'pending') {
    return (
      <section aria-labelledby={headingId} className="mo-enter rounded-[40px] border border-line bg-panel p-6 sm:p-10">
        <StatusBadge tone="menunggu">{describeApplicationStatus(application?.status)}</StatusBadge>
        <h2 id={headingId} className="mt-3 text-section text-ink">Pengajuan Anda belum diputuskan</h2>
        <p className="mt-2 text-body text-ink-2">Server sudah menerima pengajuan Anda, tetapi belum memutuskannya. Akun simulasi belum dibuat dan tidak ada saldo.</p>
        {application?.applicationNumber ? <dl className="mt-4"><DetailRow label="Nomor pengajuan">{application.applicationNumber}</DetailRow></dl> : null}
        {notice ? <InlineNotice className="mt-4" tone={notice.tone} action={notice.recheck ? { label: 'Periksa lagi', onClick: onRecheck } : undefined}>{notice.text}</InlineNotice> : null}
        {!notice ? <div className="mt-4"><Button variant="secondary" onClick={onRecheck}>Periksa lagi</Button></div> : null}
      </section>
    );
  }
  return (
    <section aria-labelledby={headingId} className="mo-enter rounded-[40px] border border-line bg-panel p-6 sm:p-10">
      <h2 id={headingId} className="text-section text-ink">Memeriksa akun simulasi Anda</h2>
      <p className="mt-2 text-body text-ink-2">Server menyatakan pengajuan Anda disetujui, tetapi akunnya belum terbaca. Layar ini belum menyatakan akun aktif.</p>
      {notice ? <InlineNotice className="mt-4" tone={notice.tone} action={notice.recheck ? { label: 'Periksa lagi', onClick: onRecheck } : undefined}>{notice.text}</InlineNotice> : <div className="mt-4"><Button variant="secondary" onClick={onRecheck}>Periksa lagi</Button></div>}
    </section>
  );
}
