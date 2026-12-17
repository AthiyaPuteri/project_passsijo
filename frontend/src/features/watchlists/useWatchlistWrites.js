import { useCallback, useEffect, useRef, useState } from 'react';
import { getAccountWriteApi } from '../../services/accountWriteSetup.js';
import { ERROR_CODES } from '../../services/appError.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { usePantauanRefresh } from '../market/pantauanContext.js';
import { describeWriteError, membershipIn, pickTargetList } from './watchlistModel.js';

const generationNow = () => useAuthStore.getState().generation;

/**
 * The watchlist WRITES of the customer screens (Batch 17b), on the non-trading write API of Batch 17a (allowlist, bound to the authentication generation, sent once, no automatic POST
 * retry, no Idempotency-Key). It adds the screen rules on top of it:
 *
 *  - ONE write at a time: while one is running another call is ignored (a double click is one write), whatever the button looked like.
 *  - What an outcome is: a 2xx is done; an answer that proves nothing (timeout, lost connection, 502/504, unreadable answer: `outcomeUncertain`) is settled by READING the lists again
 *    (the read-back). A read-back that shows the wanted state is said to be verified; one that does not leaves the message at "belum pasti". Nothing is ever repeated for the user.
 *  - Writes are not atomic with each other: when "Pantauan Utama" had to be made first and the add then failed, the message says the list is there and the stock is not on it.
 *  - A session that changed while a write was on the wire is silent: its answer is not applied to the new session, no message is shown for it (the server may have done it).
 *  - After any write that was not a session change the lists of the screen AND the layout's Pantauan (the strip, the marks) are read again, so nothing stays as it was before.
 *  - Unmounting does not undo anything: the request is not aborted (that would only make its outcome unknown); its result is simply not drawn.
 *
 * @param {{ refresh: () => unknown, readFresh: (signal?: AbortSignal) => Promise<object[]> }} lists from useWatchlistLists
 * @returns {{ busy: null | { kind: string, watchlistId?: number, instrumentId?: number }, notice: null | { tone: string, text: string, recheck: boolean }, clearNotice: () => void,
 *   addToList: Function, removeFromList: Function, createDefaultList: Function, addToTargetOrCreate: Function, recheck: () => void }}
 */
export function useWatchlistWrites({ refresh, readFresh }) {
  const api = getAccountWriteApi();
  const refreshPantauan = usePantauanRefresh();
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const settleFailure = useCallback(async (error, { kind, ids, ctx, generation }) => {
    if (error?.code === ERROR_CODES.REQUEST_ABORTED) return { outcome: 'session-changed', notice: null };
    const listName = ctx.target?.name ?? ids.listName;
    const watchlistId = ctx.target?.watchlistId ?? ids.watchlistId;
    const symbol = ids.symbol ?? 'Saham';
    if (error?.outcomeUncertain === true) {
      let fresh;
      try {
        fresh = await readFresh();
      } catch {
        fresh = null; // the read-back failed too: the outcome stays unknown
      }
      if (generationNow() !== generation) return { outcome: 'session-changed', notice: null };
      if (kind === 'create') return { outcome: 'uncertain', notice: { tone: 'uncertain', recheck: true, text: 'Belum dapat dipastikan apakah daftar Pantauan Utama sudah dibuat. Periksa lagi sebelum mencoba lagi; permintaan tidak diulang otomatis.' } };
      const seen = membershipIn(fresh, watchlistId, ids.instrumentId);
      if (kind === 'add' && seen === 'present') return { outcome: 'verified', notice: { tone: 'success', recheck: false, text: `${symbol} tercatat di ${listName}. Jawaban server tidak sampai, tetapi pembacaan ulang daftar memastikannya.` } };
      if (kind === 'remove' && seen === 'absent') return { outcome: 'verified', notice: { tone: 'success', recheck: false, text: `${symbol} tidak lagi ada di ${listName}. Jawaban server tidak sampai, tetapi pembacaan ulang daftar memastikannya.` } };
      const wanted = kind === 'add' ? 'masuk ke' : 'keluar dari';
      return { outcome: 'uncertain', notice: { tone: 'uncertain', recheck: true, text: `Belum dapat dipastikan apakah ${symbol} sudah ${wanted} ${listName}. Jawaban server tidak sampai dan pembacaan ulang belum memastikannya. Periksa lagi sebelum mengulang.` } };
    }
    const lead = ctx.created ? `Daftar ${ctx.created.name} tersedia, tetapi ${symbol} belum ditambahkan. ` : '';
    return { outcome: 'failed', notice: { tone: 'error', recheck: false, text: `${lead}${describeWriteError(error, kind)}` } };
  }, [readFresh]);

  const perform = useCallback(async (kind, ids, work) => {
    if (busyRef.current) return { outcome: 'ignored', notice: null };
    busyRef.current = true;
    const generation = generationNow();
    const ctx = { generation, created: null, target: null };
    setBusy({ kind, watchlistId: ids.watchlistId, instrumentId: ids.instrumentId });
    setNotice(null);
    let result;
    try {
      result = await work(ctx);
    } catch (error) {
      result = await settleFailure(error, { kind, ids, ctx, generation });
    } finally {
      busyRef.current = false;
    }
    if (generationNow() === generation) {
      refresh(); // the lists of this screen, and the Pantauan of the layout: neither keeps the state from before the write
      refreshPantauan?.();
    }
    if (mounted.current && generationNow() === generation) {
      setBusy(null);
      if (result.notice) setNotice(result.notice);
    }
    return result;
  }, [refresh, refreshPantauan, settleFailure]);

  const addToList = useCallback((ids) => perform('add', ids, async ({ generation }) => {
    const answer = await api.addWatchlistItem({ watchlistId: ids.watchlistId, instrumentId: ids.instrumentId, generation });
    const there = answer.data.alreadyThere;
    return { outcome: there ? 'already-there' : 'added', notice: { tone: there ? 'info' : 'success', recheck: false, text: there ? `${ids.symbol} sudah ada di ${ids.listName}.` : `${ids.symbol} ditambahkan ke ${ids.listName}.` } };
  }), [api, perform]);

  const removeFromList = useCallback((ids) => perform('remove', ids, async ({ generation }) => {
    await api.removeWatchlistItem({ watchlistId: ids.watchlistId, instrumentId: ids.instrumentId, generation });
    return { outcome: 'removed', notice: { tone: 'success', recheck: false, text: `${ids.symbol} dihapus dari ${ids.listName}.` } };
  }), [api, perform]);

  /** The user pressed "Buat daftar Pantauan Utama": the only place a list is made without an instrument. */
  const createDefaultList = useCallback(() => perform('create', {}, async ({ generation }) => {
    const made = await api.createDefaultWatchlist({ userInitiated: true, generation });
    const name = made.watchlist.name;
    const text = {
      created: `Daftar ${name} dibuat.`,
      'already-present': `Daftar ${name} sudah ada.`,
    }[made.outcome] ?? `Daftar ${name} ada, tetapi tidak dapat dipastikan apakah permintaan ini yang membuatnya.`;
    return { outcome: made.outcome, notice: { tone: 'info', recheck: false, text } };
  }), [api, perform]);

  /**
   * "Tambah ke pantauan" on Detail saham: add to the target list (watchlistModel.pickTargetList); when the user has NO list, make "Pantauan Utama" first (this IS the user's action)
   * and then add. Two writes, not one: no atomicity is claimed.
   */
  const addToTargetOrCreate = useCallback(({ lists, instrumentId, symbol }) => perform('add', { instrumentId, symbol }, async (ctx) => {
    let target = pickTargetList(lists);
    let madeNow = false;
    if (target === null) {
      const made = await api.createDefaultWatchlist({ userInitiated: true, generation: ctx.generation });
      ctx.created = made.watchlist;
      madeNow = made.outcome === 'created';
      target = made.watchlist;
    }
    ctx.target = { watchlistId: target.watchlistId, name: target.name };
    const answer = await api.addWatchlistItem({ watchlistId: target.watchlistId, instrumentId, generation: ctx.generation });
    const there = answer.data.alreadyThere;
    const text = there ? `${symbol} sudah ada di ${target.name}.` : madeNow ? `Daftar ${target.name} dibuat dan ${symbol} ditambahkan.` : `${symbol} ditambahkan ke ${target.name}.`;
    return { outcome: there ? 'already-there' : 'added', notice: { tone: there ? 'info' : 'success', recheck: false, text } };
  }), [api, perform]);

  const recheck = useCallback(() => {
    refresh();
    refreshPantauan?.();
  }, [refresh, refreshPantauan]);

  return { busy, notice, clearNotice: () => setNotice(null), addToList, removeFromList, createDefaultList, addToTargetOrCreate, recheck };
}
