import { useRef } from 'react';
import { Button, EmptyState, ErrorState, InlineNotice, LoadingState } from '../../components/index.js';
import { Card } from './Card.jsx';
import { NotificationItem } from './NotificationItem.jsx';

const EMPTY = {
  none: { title: 'Belum ada notifikasi.', description: 'Notifikasi tentang order, dokumen, dan akun Anda tampil di sini.' },
  filtered: { title: 'Tidak ada notifikasi yang belum dibaca.', description: 'Semua notifikasi sudah dibaca.' },
};

/**
 * The customer "Notifikasi" page, DERIVED (there is no screen of its own in FigCraft: it takes the row of the bell's panel, s44, and the tabs, table-less list and paging of s24 "Dokumen"; Batch 17c, decision K1): the title, the
 * result of the last write in words, the tabs "Semua" / "Belum dibaca", "Tandai semua dibaca", and ONE page of notifications. It draws the state of the read it is given and fetches nothing: every button only calls a
 * callback. The unread count is the server's number of ALL unread notifications (not only this page). It is not an exact reproduction of a FigCraft screen.
 *
 * @param {object} props
 * @param {object} props.view from useNotificationsPage: `list` (status, data, unreadCount, ...), `busy`, `notice`, and the callbacks
 * @param {boolean} props.unreadOnly the "Belum dibaca" filter
 * @param {boolean} [props.invalidFilter] the address held a filter this page does not know; it was ignored, and this says so
 * @param {(unreadOnly: boolean) => void} props.onFilterChange
 * @param {(page: number) => void} props.onPageChange
 */
export function NotificationsPage({ view, unreadOnly, invalidFilter = false, onFilterChange, onPageChange }) {
  const { list, notice, busy } = view;
  const titleRef = useRef(null);
  const writing = busy !== null;
  const data = list.data;
  const go = (next) => {
    onPageChange(next);
    titleRef.current?.focus();
  };
  const canMarkAll = list.unreadCount !== null && list.unreadCount > 0;

  return (
    <div className="flex flex-col gap-8">
      <header className="mt-2 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="text-page font-bold text-ink">Notifikasi</h1>
          <p className="mt-1 text-body text-ink-2">Kabar tentang order, dokumen, dan akun simulasi Anda.</p>
        </div>
        {canMarkAll ? (
          <Button variant="secondary" disabled={writing} loading={busy?.kind === 'readAll'} loadingLabel="Menandai…" onClick={view.onMarkAllRead}>Tandai semua dibaca</Button>
        ) : null}
      </header>

      {invalidFilter ? <p role="status" className="rounded-card bg-warning-soft px-5 py-4 text-label text-warning sm:px-8">Filter pada alamat tidak dikenal, jadi diabaikan. Daftar menampilkan semua notifikasi.</p> : null}
      {notice ? <InlineNotice tone={notice.tone} onDismiss={view.onDismissNotice} action={notice.recheck ? { label: 'Periksa lagi', onClick: view.onRecheck } : undefined}>{notice.text}</InlineNotice> : null}

      <Card labelledBy="daftar-notifikasi-title">
        <h2 id="daftar-notifikasi-title" ref={titleRef} tabIndex={-1} className="sr-only">Daftar notifikasi</h2>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div role="group" aria-label="Tampilan notifikasi" className="inline-flex max-w-full flex-wrap rounded-pill bg-disabled">
            {[{ unread: false, label: 'Semua' }, { unread: true, label: list.unreadCount === null ? 'Belum dibaca' : `Belum dibaca (${list.unreadCount})` }].map((tab) => (tab.unread === unreadOnly ? (
              <span key={tab.label} aria-current="true" className="inline-flex min-h-11 items-center rounded-pill bg-panel px-3 text-label font-bold text-ink shadow-card sm:px-4">{tab.label}</span>
            ) : (
              <button key={tab.label} type="button" onClick={() => onFilterChange(tab.unread)} className="mo-tint focus-ring min-h-11 rounded-pill px-3 text-label text-ink sm:px-4">{tab.label}</button>
            )))}
          </div>
        </div>

        {list.status === 'loading' ? <LoadingState embedded label="Memuat notifikasi…" shape="text" rows={5} className="mt-6 min-h-[240px]" /> : null}
        {list.status === 'error' ? (
          <ErrorState embedded className="mt-6" title="Notifikasi tidak dapat dimuat" message={list.errorMessage} requestId={list.error?.requestId ?? null} onRetry={list.retry} retrying={list.retrying} />
        ) : null}
        {list.status === 'empty' && list.reason !== 'range' ? (
          <EmptyState embedded className="mt-6" title={EMPTY[list.reason].title} description={EMPTY[list.reason].description}
            action={list.reason === 'filtered' ? <Button variant="secondary" onClick={() => onFilterChange(false)}>Tampilkan semua notifikasi</Button> : null} />
        ) : null}
        {list.status === 'empty' && list.reason === 'range' ? (
          <EmptyState embedded className="mt-6" title="Halaman ini tidak berisi notifikasi." description={`Daftar hanya sampai halaman ${data.pageCount}.`} action={<Button variant="secondary" onClick={() => go(1)}>Ke halaman pertama</Button>} />
        ) : null}

        {list.status === 'ready' ? (
          <>
            {list.stale ? <p role="status" className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">Pembaruan terakhir gagal. Daftar di bawah mungkin sudah tidak terbaru.</p> : null}
            <ul aria-label={`Notifikasi, halaman ${data.page} dari ${data.pageCount}`} className="mt-6 divide-y divide-line">
              {data.rows.map((item) => (
                <NotificationItem key={item.id} item={item} busy={writing} onMarkRead={view.onMarkRead} />
              ))}
            </ul>
          </>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <p role="status" className="text-label text-ink-2">
            {list.status === 'ready' ? `Menampilkan ${data.from}–${data.to} dari ${data.total} notifikasi, halaman ${data.page} dari ${data.pageCount}` : list.status === 'loading' ? 'Memuat…' : ''}
          </p>
          <div className="flex flex-wrap gap-3" role="group" aria-label="Halaman notifikasi">
            <Button variant="secondary" disabled={list.status !== 'ready' || data.page <= 1} onClick={() => go(data.page - 1)}>Sebelumnya</Button>
            <Button variant="secondary" disabled={list.status !== 'ready' || data.page >= data.pageCount} onClick={() => go(data.page + 1)}>Berikutnya</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
