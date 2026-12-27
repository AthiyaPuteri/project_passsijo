import { useCallback, useEffect, useRef, useState } from 'react';
import { getAccountWriteApi } from '../../services/accountWriteSetup.js';
import { useLanguage } from '../../i18n/index.js';
import { sentences, translate } from '../../i18n/translate.js';
import { ERROR_CODES } from '../../services/appError.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { usePantauanRefresh } from '../market/pantauanContext.js';
import { WATCHLIST_MESSAGES } from './messages.js';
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
 *   createList: Function, deleteList: Function, addToList: Function, removeFromList: Function, createDefaultList: Function, addToTargetOrCreate: Function, recheck: () => void }}
 */
export function useWatchlistWrites({ refresh, readFresh }) {
  const api = getAccountWriteApi();
  const refreshPantauan = usePantauanRefresh();
  const language = useLanguage(); // a notice is written in the language of the moment it is made
  const say = useCallback((key, values) => translate(WATCHLIST_MESSAGES, language, key, values), [language]);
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
    const symbol = ids.symbol ?? say('stock');
    const named = { symbol, list: listName };
    if (error?.outcomeUncertain === true) {
      let fresh;
      try {
        fresh = await readFresh();
      } catch {
        fresh = null; // the read-back failed too: the outcome stays unknown
      }
      if (generationNow() !== generation) return { outcome: 'session-changed', notice: null };
      if (kind === 'create') return { outcome: 'uncertain', notice: { tone: 'uncertain', recheck: true, text: say('unsure.create') } };
      if (kind === 'delete') {
        const gone = fresh !== null && !fresh.some((list) => list.watchlistId === watchlistId);
        return gone ? { outcome: 'verified', notice: { tone: 'success', recheck: false, text: say('verified.delete', named) } } : { outcome: 'uncertain', notice: { tone: 'uncertain', recheck: true, text: say('unsure.delete', named) } };
      }
      const seen = membershipIn(fresh, watchlistId, ids.instrumentId);
      if (kind === 'add' && seen === 'present') return { outcome: 'verified', notice: { tone: 'success', recheck: false, text: say('verified.add', named) } };
      if (kind === 'remove' && seen === 'absent') return { outcome: 'verified', notice: { tone: 'success', recheck: false, text: say('verified.remove', named) } };
      return { outcome: 'uncertain', notice: { tone: 'uncertain', recheck: true, text: say(kind === 'add' ? 'unsure.add' : 'unsure.remove', named) } };
    }
    const lead = ctx.created ? say('lead.created', { list: ctx.created.name, symbol }) : null;
    return { outcome: 'failed', notice: { tone: 'error', recheck: false, text: sentences(lead, describeWriteError(error, kind, language)) } };
  }, [readFresh, say, language]);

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
    return { outcome: there ? 'already-there' : 'added', notice: { tone: there ? 'info' : 'success', recheck: false, text: say(there ? 'alreadyThere' : 'added', { symbol: ids.symbol, list: ids.listName }) } };
  }), [api, perform, say]);

  const removeFromList = useCallback((ids) => perform('remove', ids, async ({ generation }) => {
    await api.removeWatchlistItem({ watchlistId: ids.watchlistId, instrumentId: ids.instrumentId, generation });
    return { outcome: 'removed', notice: { tone: 'success', recheck: false, text: say('removed', { symbol: ids.symbol, list: ids.listName }) } };
  }), [api, perform, say]);

  /** "Daftar baru": a list with the name the user typed. */
  const createList = useCallback((name) => perform('create', {}, async ({ generation }) => {
    await api.createWatchlist({ name, generation });
    return { outcome: 'created', notice: { tone: 'success', recheck: false, text: say('made.created', { list: name }) } };
  }), [api, perform, say]);

  const deleteList = useCallback((ids) => perform('delete', ids, async ({ generation }) => {
    await api.deleteWatchlist({ watchlistId: ids.watchlistId, generation });
    return { outcome: 'deleted', notice: { tone: 'success', recheck: false, text: say('deleted', { list: ids.listName }) } };
  }), [api, perform, say]);

  /** The user pressed "Buat daftar Pantauan Utama": the first list, with the name every screen knows. */
  const createDefaultList = useCallback(() => perform('create', {}, async ({ generation }) => {
    const made = await api.createDefaultWatchlist({ userInitiated: true, generation });
    const name = made.watchlist.name;
    const text = say(['created', 'already-present'].includes(made.outcome) ? `made.${made.outcome}` : 'made.unsure', { list: name });
    return { outcome: made.outcome, notice: { tone: 'info', recheck: false, text } };
  }), [api, perform, say]);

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
    const text = say(there ? 'alreadyThere' : madeNow ? 'madeAndAdded' : 'added', { symbol, list: target.name });
    return { outcome: there ? 'already-there' : 'added', notice: { tone: there ? 'info' : 'success', recheck: false, text } };
  }), [api, perform, say]);

  const recheck = useCallback(() => {
    refresh();
    refreshPantauan?.();
  }, [refresh, refreshPantauan]);

  return { busy, notice, clearNotice: () => setNotice(null), createList, deleteList, addToList, removeFromList, createDefaultList, addToTargetOrCreate, recheck };
}
