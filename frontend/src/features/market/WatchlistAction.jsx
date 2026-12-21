import { Button } from '../../components/index.js';
import { MarketLink } from './MarketLink.jsx';

const STATIC_CLASS = 'focus-ring inline-flex min-h-11 cursor-not-allowed items-center rounded-pill border border-line px-5 text-body font-bold text-ink-3';

/**
 * The Pantauan button of Detail saham (Batch 17b), as presentation. It draws what the controller (features/watchlists/useWatchlistToggle) decided and calls only `onToggle`:
 *   no `watchlist` prop   the old disabled button (a screen or test without the controller); `watched` only chooses its words
 *   'unknown'             disabled "Pantauan": the lists are not read yet (or could not be), so there is no promise to make
 *   'add' / 'remove'      "Tambah ke pantauan" / "Hapus dari pantauan"; busy while a write runs (a second press is ignored by the controller anyway)
 *   'manage'              the instrument is on several lists: a link to the page where each list is its own card
 *
 * @param {object} props
 * @param {{ state: 'unknown' | 'add' | 'remove' | 'manage', busy: boolean, listName: string | null, onToggle?: () => void } | null} props.watchlist
 * @param {boolean | null} props.watched
 */
export function WatchlistAction({ watchlist, watched }) {
  if (watchlist === null || watchlist === undefined) {
    return (
      <button type="button" disabled title="Mengelola pantauan belum tersedia" className={STATIC_CLASS}>
        {watched === true ? 'Hapus dari pantauan' : watched === false ? 'Tambah ke pantauan' : 'Pantauan'}
      </button>
    );
  }
  if (watchlist.state === 'unknown') {
    return <button type="button" disabled title="Pantauan belum dapat dibaca" className={STATIC_CLASS}>Pantauan</button>;
  }
  if (watchlist.state === 'manage') {
    return <MarketLink to="/app/watchlists" className="focus-ring inline-flex min-h-11 items-center rounded-pill border border-ink-3 px-5 text-body font-bold text-ink no-underline hover:bg-bg">Kelola di Pantauan</MarketLink>;
  }
  const remove = watchlist.state === 'remove';
  return (
    <Button variant="secondary" onClick={watchlist.onToggle} loading={watchlist.busy} loadingLabel={remove ? 'Menghapus…' : 'Menambahkan…'} title={remove ? `Hapus dari ${watchlist.listName}` : undefined}>
      {remove ? 'Hapus dari pantauan' : 'Tambah ke pantauan'}
    </Button>
  );
}
