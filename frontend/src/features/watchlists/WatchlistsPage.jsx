import { useState } from 'react';
import { Button, EmptyState, ErrorState, InlineNotice, LoadingState, NameDialog, Reveal, StaleNotice } from '../../components/index.js';
import { useT } from '../../i18n/index.js';
import { WATCHLIST_MESSAGES } from './messages.js';
import { Card } from './Card.jsx';
import { DeleteListDialog } from './DeleteListDialog.jsx';
import { WatchlistCard } from './WatchlistCard.jsx';

const NAME_MAX = 80; // the contract's numbers
const LISTS_MAX = 10;

/**
 * The customer "Kelola pantauan" page (FigCraft s43), as presentation: the title and sentence, the notice about the last write, "Daftar baru" (up to ten lists), and one card per list, which can be deleted after a question. A watchlist belongs to the USER
 * (not to an account or run), so there is no account box here. It draws the state of the read it is given and fetches nothing: every button only calls a callback of the controller.
 * With no list at all the user is offered "Buat daftar Pantauan Utama" (a deliberate action; nothing is created by opening this page).
 *
 * @param {{ view: ReturnType<typeof import('./useWatchlistsPage.js').useWatchlistsPage> }} props
 */
export function WatchlistsPage({ view }) {
  const { lists, picker, notice, busy } = view;
  const writing = busy !== null;
  const t = useT(WATCHLIST_MESSAGES);
  const [naming, setNaming] = useState(false);
  const [deleting, setDeleting] = useState(null); // the card of the list
  return (
    <div className="flex flex-col gap-6">
      <header className="mt-2 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 id="pantauan-title" tabIndex={-1} className="text-page font-bold text-ink outline-none">{t('title')}</h1>
          <p className="mt-1 text-body text-ink-2">{t('lead')}</p>
        </div>
        {lists.status === 'ready' && lists.cards.length < LISTS_MAX ? <Button variant="secondary" disabled={writing} onClick={() => setNaming(true)}>{t('newList')}</Button> : null}
      </header>

      {notice ? (
        <InlineNotice tone={notice.tone} onDismiss={view.onDismissNotice} action={notice.recheck ? { label: t('recheck'), onClick: view.onRecheck } : undefined}>{notice.text}</InlineNotice>
      ) : null}
      {writing ? <p role="status" className="text-label text-ink-2">{t(`busy.${busy.kind}`)}</p> : null}

      <Reveal status={lists.status} className="flex flex-col gap-6">
        {lists.status === 'loading' ? <LoadingState label={t('loading')} shape="table" rows={4} /> : null}
        {lists.status === 'error' ? <ErrorState title={t('loadError')} message={lists.errorMessage} requestId={lists.error?.requestId ?? null} onRetry={lists.retry} retrying={lists.retrying} /> : null}
        {lists.status === 'empty' ? (
          <Card label={t('empty.label')}>
            <EmptyState embedded title={t('empty.title')} description={t('empty.text')} action={<Button onClick={view.onCreateDefault} disabled={writing} loading={busy?.kind === 'create'} loadingLabel={t('empty.creating')}>{t('empty.create')}</Button>} />
          </Card>
        ) : null}
        {lists.status === 'ready' ? (
          <>
            {lists.stale ? <StaleNotice onRefresh={lists.retry} refreshing={lists.retrying} /> : null}
            {lists.cards.map((card) => (
              <WatchlistCard
                key={card.watchlistId}
                card={card}
                busy={writing}
                picker={picker !== null && picker.watchlistId === card.watchlistId ? picker : null}
                onDelete={() => setDeleting(card)}
                onOpenPicker={() => view.onOpenPicker(card.watchlistId)}
                onClosePicker={view.onClosePicker}
                onPickerPage={view.onPickerPage}
                onAdd={(instrument) => view.onAdd(card.watchlistId, instrument)}
                onRemove={(item) => view.onRemove(card.watchlistId, item)}
              />
            ))}
          </>
        ) : null}
      </Reveal>

      {naming ? (
        <NameDialog
          title={t('new.title')}
          label={t('new.label')}
          maxLength={NAME_MAX}
          confirm={t('new.confirm')}
          cancel={t('cancel')}
          onConfirm={(name) => {
            setNaming(false);
            view.onCreateList(name);
          }}
          onClose={() => setNaming(false)}
          returnFocusId="pantauan-title"
        />
      ) : null}
      {deleting ? (
        <DeleteListDialog
          list={deleting.name}
          onConfirm={() => {
            setDeleting(null);
            view.onDeleteList(deleting);
          }}
          onClose={() => setDeleting(null)}
          returnFocusId="pantauan-title"
        />
      ) : null}
    </div>
  );
}
