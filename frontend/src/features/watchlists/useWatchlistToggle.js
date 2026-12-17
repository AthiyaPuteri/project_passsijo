import { useMemo } from 'react';
import { toggleModeOf } from './watchlistModel.js';
import { useWatchlistLists } from './useWatchlistLists.js';
import { useWatchlistWrites } from './useWatchlistWrites.js';

/**
 * The "Tambah ke pantauan" / "Hapus dari pantauan" button of Detail saham (Batch 17b), from the lists that were READ (GET /watchlists, its own read) so the mark never comes from a guess:
 *   state 'unknown'   the lists are loading or failed: the button is drawn without a promise ("Pantauan"), disabled
 *   state 'add'       the instrument is on no list: adds it to "Pantauan Utama" (or the oldest list), making "Pantauan Utama" first when the user has no list
 *   state 'remove'    it is on exactly one list: removes it from that list
 *   state 'manage'    it is on several lists: no hidden multi-write; the button leads to /app/watchlists
 * `listName` says which list the action is about. After a write this screen's lists and the layout's Pantauan are read again (useWatchlistWrites).
 *
 * @param {{ instrumentId: number, symbol: string | null }} props
 */
export function useWatchlistToggle({ instrumentId, symbol }) {
  const lists = useWatchlistLists();
  const writes = useWatchlistWrites(lists);
  return useMemo(() => {
    const label = symbol ?? 'Saham';
    const base = { busy: writes.busy !== null, notice: writes.notice, onDismissNotice: writes.clearNotice, onRecheck: writes.recheck };
    if (lists.status !== 'ready') return { ...base, state: 'unknown', listName: null, retry: lists.status === 'error' ? lists.refresh : null };
    const { mode, holder } = toggleModeOf(lists.lists, instrumentId);
    if (mode === 'remove') {
      return { ...base, state: 'remove', listName: holder.name, onToggle: () => writes.removeFromList({ watchlistId: holder.watchlistId, instrumentId, symbol: label, listName: holder.name }) };
    }
    if (mode === 'manage') return { ...base, state: 'manage', listName: null };
    return { ...base, state: 'add', listName: null, onToggle: () => writes.addToTargetOrCreate({ lists: lists.lists, instrumentId, symbol: label }) };
  }, [lists, writes, instrumentId, symbol]);
}
