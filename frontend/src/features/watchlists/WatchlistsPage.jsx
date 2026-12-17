import { Button, EmptyState, ErrorState, InlineNotice, LoadingState, StaleNotice } from '../../components/index.js';
import { Card } from './Card.jsx';
import { WatchlistCard } from './WatchlistCard.jsx';

/**
 * The customer "Kelola pantauan" page (FigCraft s43), as presentation: the title and sentence, the notice about the last write, and one card per list. A watchlist belongs to the USER
 * (not to an account or run), so there is no account box here. It draws the state of the read it is given and fetches nothing: every button only calls a callback of the controller.
 * With no list at all the user is offered "Buat daftar Pantauan Utama" (a deliberate action; nothing is created by opening this page).
 *
 * @param {{ view: ReturnType<typeof import('./useWatchlistsPage.js').useWatchlistsPage> }} props
 */
export function WatchlistsPage({ view }) {
  const { lists, picker, notice, busy } = view;
  const writing = busy !== null;
  return (
    <div className="flex flex-col gap-8">
      <header className="mt-2">
        <h1 className="text-page font-bold text-ink">Kelola pantauan</h1>
        <p className="mt-1 text-body text-ink-2">Saham di daftar ini tampil di baris Pantauan pada setiap halaman.</p>
      </header>

      {notice ? (
        <InlineNotice tone={notice.tone} onDismiss={view.onDismissNotice} action={notice.recheck ? { label: 'Periksa lagi', onClick: view.onRecheck } : undefined}>{notice.text}</InlineNotice>
      ) : null}
      {writing ? <p role="status" className="text-label text-ink-2">{busy.kind === 'remove' ? 'Menghapus saham…' : busy.kind === 'create' ? 'Membuat daftar…' : 'Menambahkan saham…'}</p> : null}

      {lists.status === 'loading' ? <LoadingState label="Memuat pantauan…" /> : null}
      {lists.status === 'error' ? <ErrorState title="Pantauan tidak dapat dimuat" message={lists.errorMessage} requestId={lists.error?.requestId ?? null} onRetry={lists.retry} retrying={lists.retrying} /> : null}
      {lists.status === 'empty' ? (
        <Card label="Belum ada daftar pantauan">
          <EmptyState embedded title="Belum ada daftar pantauan." description="Buat daftar Pantauan Utama untuk mulai memantau saham. Daftar baru dibuat setelah Anda menekan tombol ini." action={<Button onClick={view.onCreateDefault} disabled={writing} loading={busy?.kind === 'create'} loadingLabel="Membuat…">Buat daftar Pantauan Utama</Button>} />
        </Card>
      ) : null}
      {lists.status === 'ready' ? (
        <>
          {lists.stale ? <StaleNotice onRefresh={lists.retry} refreshing={lists.retrying} /> : null}
          {lists.cards.length > 1 ? <p className="text-label text-ink-2">Anda punya {lists.cards.length} daftar. Baris Pantauan di atas menampilkan saham dari semua daftar, masing-masing sekali.</p> : null}
          {lists.cards.map((card) => (
            <WatchlistCard
              key={card.watchlistId}
              card={card}
              busy={writing}
              picker={picker !== null && picker.watchlistId === card.watchlistId ? picker : null}
              onOpenPicker={() => view.onOpenPicker(card.watchlistId)}
              onClosePicker={view.onClosePicker}
              onPickerPage={view.onPickerPage}
              onAdd={(instrument) => view.onAdd(card.watchlistId, instrument)}
              onRemove={(item) => view.onRemove(card.watchlistId, item)}
            />
          ))}
        </>
      ) : null}
    </div>
  );
}
