import { useCallback, useMemo, useState } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getMarketApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { useWatchlistLists } from './useWatchlistLists.js';
import { useWatchlistWrites } from './useWatchlistWrites.js';

/** Instruments of one page of the picker. The contract pages on the server and has NO search parameter, so the picker pages and does not filter (CONTRACT PENDING). */
export const PICKER_PAGE_SIZE = 20;

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;
const STATUS_WORD = { SUSPENDED: 'Dihentikan', DELISTED: 'Tidak diperdagangkan' };

/**
 * The data and actions of /app/watchlists (Batch 17b; FigCraft "Kelola pantauan"):
 *
 *   GET /watchlists            every list of the user with its items and newest quotes (each list is its own card: nothing is merged)
 *   GET /instruments?page      the picker behind "Tambah saham" (read only while it is open)
 *   writes                     add, remove, and "Buat daftar Pantauan Utama" (useWatchlistWrites)
 *
 * Nothing is fetched for the page until it is on screen; nothing is written until the user presses a button. An item has no previous close, so the change column says "belum tersedia"
 * (as the strip does) and no figure is made up. The price shown is the item's own quote, with "Data lama" when that quote is stale.
 */
export function useWatchlistsPage() {
  const marketApi = getMarketApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const lists = useWatchlistLists();
  const writes = useWatchlistWrites(lists);
  const [picker, setPicker] = useState(null); // { watchlistId, page } or null

  const instruments = useReadResource(({ signal }) => marketApi.listInstruments({ page: picker.page, pageSize: PICKER_PAGE_SIZE, signal }), {
    enabled: picker !== null,
    key: `watchlists:picker:${picker?.page ?? 0}`,
    context: authContext,
    getContext: authContextNow,
  });

  const openPicker = useCallback((watchlistId) => setPicker({ watchlistId, page: 1 }), []);
  const closePicker = useCallback(() => setPicker(null), []);
  const pickerPage = useCallback((page) => setPicker((current) => (current === null ? null : { ...current, page })), []);

  const view = useMemo(() => {
    const cards = lists.lists?.map((list) => ({
      watchlistId: list.watchlistId,
      name: list.name,
      items: list.items.map((item) => ({
        id: item.instrumentId,
        symbol: item.symbol,
        name: item.name,
        last: item.quote ? item.quote.lastPrice : null,
        observedAt: item.quote ? item.quote.observedAt : null,
        stale: item.quote ? item.quote.isStale : false,
        suspended: STATUS_WORD[item.status] ?? null,
      })),
    })) ?? null;

    let status = lists.status;
    if (status === 'ready' && cards.length === 0) status = 'empty';
    const section = { status, cards, error: lists.error, errorMessage: lists.error ? describeSectionError(lists.error) : null, stale: lists.stale, retry: lists.refresh, retrying: lists.retrying };

    let pickerView = null;
    if (picker !== null) {
      const card = cards?.find((entry) => entry.watchlistId === picker.watchlistId) ?? null;
      const base = { watchlistId: picker.watchlistId, listName: card?.name ?? '', page: picker.page, retry: instruments.refresh, retrying: instruments.isLoading };
      if (instruments.hasLoaded) {
        const { items, pageSize, total } = instruments.data;
        const held = new Set(card?.items.map((item) => item.id) ?? []);
        pickerView = {
          ...base,
          status: 'ready',
          pageCount: Math.max(1, Math.ceil(total / pageSize)),
          total,
          rows: items.map((item) => ({ id: item.instrumentId, symbol: item.symbol, name: item.name, note: STATUS_WORD[item.status] ?? null, listed: held.has(item.instrumentId) })),
        };
      } else if (instruments.error) pickerView = { ...base, status: 'error', errorMessage: describeSectionError(instruments.error) };
      else pickerView = { ...base, status: 'loading' };
    }
    return { lists: section, picker: pickerView };
  }, [lists, picker, instruments]);

  const nameOf = (watchlistId) => lists.lists?.find((list) => list.watchlistId === watchlistId)?.name ?? 'daftar ini';
  return {
    ...view,
    busy: writes.busy,
    notice: writes.notice,
    onDismissNotice: writes.clearNotice,
    onRecheck: writes.recheck,
    onCreateDefault: writes.createDefaultList,
    onAdd: (watchlistId, instrument) => writes.addToList({ watchlistId, instrumentId: instrument.id, symbol: instrument.symbol, listName: nameOf(watchlistId) }),
    onRemove: (watchlistId, item) => writes.removeFromList({ watchlistId, instrumentId: item.id, symbol: item.symbol, listName: nameOf(watchlistId) }),
    onOpenPicker: openPicker,
    onClosePicker: closePicker,
    onPickerPage: pickerPage,
  };
}
