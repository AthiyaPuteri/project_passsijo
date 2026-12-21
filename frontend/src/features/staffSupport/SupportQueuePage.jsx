import { useState } from 'react';
import { Button, EmptyState, ErrorState, LoadingState, StaleNotice, TextInput } from '../../components/index.js';
import { describeStaffReadError } from '../staff/staffModel.js';
import { CaseRow } from './CaseRow.jsx';
import { SCOPE_WORDS } from './staffSupportModel.js';
import { SCOPES } from '../../utils/staffSupportContract.js';

export const QUEUE_HEADING_ID = 'staff-support-heading';

/**
 * Dukungan (FigCraft s69): the cases the server lists for this staff member, in the server's order (most urgent first: nothing is sorted here), with a scope (Semua, Antrean, Milik saya), pages and a manual refresh. A card has no message text.
 * An ADMIN can read any case but the list never holds other agents' cases, so an ADMIN gets a small way to open a case by its number (`onOpenById`); it only goes to the page of that case, where the server decides.
 * @param {{ read: object, scope: string, page: number, pageSize: number, onScope: (scope: string) => void, onPage: (page: number) => void, onOpenById?: (caseId: number) => void }} props
 */
export function SupportQueuePage({ read, scope, page, pageSize, onScope, onPage, onOpenById }) {
  const [idText, setIdText] = useState('');
  const total = read.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const idValid = /^[1-9]\d{0,15}$/.test(idText.trim());
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 id={QUEUE_HEADING_ID} tabIndex={-1} className="text-page font-bold text-ink focus:outline-none">Dukungan</h1>
          <p className="mt-1 text-body text-ink-2">Kasus nasabah yang menunggu atau ditugaskan kepada Anda.</p>
        </div>
        {read.status === 'ready' ? <Button variant="secondary" onClick={read.retry} loading={read.refreshing} loadingLabel="Memuat ulang…">Muat ulang</Button> : null}
      </div>
      <div role="group" aria-label="Cakupan daftar" className="flex flex-wrap gap-2">
        {SCOPES.map((item) => (
          <Button key={item} variant={item === scope ? 'primary' : 'secondary'} onClick={() => onScope(item)} aria-pressed={item === scope}>{SCOPE_WORDS[item].label}</Button>
        ))}
      </div>
      <p className="text-label text-ink-2">{SCOPE_WORDS[scope].about}</p>
      {onOpenById ? (
        <form className="flex max-w-md flex-col gap-2" onSubmit={(event) => { event.preventDefault(); if (idValid) onOpenById(Number(idText.trim())); }}>
          <label htmlFor="staff-support-open-id" className="text-label font-bold text-ink">Buka kasus menurut ID (Admin)</label>
          <div className="flex flex-wrap gap-2">
            <TextInput id="staff-support-open-id" inputMode="numeric" autoComplete="off" value={idText} onChange={(event) => setIdText(event.target.value)} />
            <Button type="submit" variant="secondary" disabled={!idValid}>Buka</Button>
          </div>
          <p className="text-caption text-ink-2">Admin dapat membaca kasus siapa pun, tetapi hanya petugas yang ditugaskan yang dapat membalas atau menyelesaikannya.</p>
        </form>
      ) : null}
      {read.status === 'loading' ? <LoadingState label="Memuat kasus…" shape="text" rows={4} /> : null}
      {read.status === 'error' ? <ErrorState title="Kasus tidak dapat dimuat" message={describeStaffReadError(read.error)} requestId={read.error?.requestId ?? null} onRetry={read.retry} retrying={read.retrying} /> : null}
      {read.status === 'ready' && read.stale ? <StaleNotice message="Pembaruan terakhir gagal. Daftar di bawah mungkin sudah berubah." onRefresh={read.retry} refreshing={read.refreshing} /> : null}
      {read.status === 'ready' && read.data.items.length === 0 ? (
        <EmptyState embedded title={page > 1 ? 'Halaman ini sudah kosong' : 'Tidak ada kasus'} description={page > 1 ? 'Daftar berubah sejak halaman ini dimuat.' : 'Tidak ada kasus pada cakupan ini sekarang.'} action={page > 1 ? <Button variant="secondary" onClick={() => onPage(1)}>Ke halaman pertama</Button> : null} />
      ) : null}
      {read.status === 'ready' && read.data.items.length > 0 ? (
        <>
          <ul className="grid gap-4 lg:grid-cols-2">{read.data.items.map((supportCase) => <CaseRow key={supportCase.caseId} supportCase={supportCase} />)}</ul>
          <nav aria-label="Halaman daftar kasus" className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-label text-ink-2">Halaman {read.data.page} dari {pages}, {total} kasus</p>
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" disabled={page <= 1 || read.refreshing} onClick={() => onPage(page - 1)}>Sebelumnya</Button>
              <Button variant="secondary" disabled={page >= pages || read.refreshing} onClick={() => onPage(page + 1)}>Berikutnya</Button>
            </div>
          </nav>
        </>
      ) : null}
    </div>
  );
}
