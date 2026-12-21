import { useCallback, useEffect, useRef, useState } from 'react';
import { getAccountWriteApi } from '../../services/accountWriteSetup.js';
import { ERROR_CODES } from '../../services/appError.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeWriteError, stateIn } from './notificationModel.js';

const generationNow = () => useAuthStore.getState().generation;

/**
 * The notification WRITES of the customer screens (Batch 17c): mark one as read, mark all as read. They go through the non-trading write API of Batch 17a (allowlist, bound to the authentication generation, sent once, no automatic POST
 * retry, no Idempotency-Key: the contract of these two calls has none). The screen rules on top of it:
 *
 *  - ONE write at a time per screen: while one runs another call is ignored (a double click is one write).
 *  - NOTHING is counted by the client. After a write the server's own numbers are read again (the list and `unreadCount`): the badge is never decremented and "all read" is never assumed from a POST. The answer of "read all"
 *    (`updated`) is not compared with the count the screen had: notifications may have arrived or been read elsewhere.
 *  - An answer that proves nothing (timeout, lost connection, 502/504, unreadable answer: `outcomeUncertain`) is settled by READING again: mark one is verified when the notification is on the page read back and says it is read; mark all is
 *    verified when the server's unread count is 0. Anything else stays "belum pasti" with a manual "Periksa lagi" (a READ). Nothing is repeated for the user: marking as read is idempotent on the server (reading it again keeps the first
 *    read time), but it is the customer who presses again.
 *  - A session that changed while a write was on the wire is silent: its answer is not applied to the new session and no message is shown for it.
 *  - After any write that was not a session change the screen's own read is refreshed, and `afterWrite` tells the OTHER view (the bell or the page) to read again, so they never keep different numbers.
 *  - Unmounting does not undo anything: the request is not aborted (that would only make its outcome unknown); its result is simply not drawn.
 *
 * @param {{ refresh: () => unknown, readFresh: (signal?: AbortSignal) => Promise<{ items: object[], unreadCount: number }>, afterWrite?: () => unknown }} options
 * @returns {{ busy: null | { kind: string, notificationId?: number }, notice: null | { tone: string, text: string, recheck: boolean }, clearNotice: () => void, markRead: Function, markAllRead: Function, recheck: () => void }}
 */
export function useNotificationWrites({ refresh, readFresh, afterWrite }) {
  const api = getAccountWriteApi();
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

  const settleFailure = useCallback(async (error, { kind, notificationId, generation }) => {
    if (error?.code === ERROR_CODES.REQUEST_ABORTED) return { notice: null };
    if (error?.outcomeUncertain === true) {
      let fresh;
      try {
        fresh = await readFresh();
      } catch {
        fresh = null; // the read-back failed too: the outcome stays unknown
      }
      if (generationNow() !== generation) return { notice: null };
      const verified = kind === 'readAll' ? fresh?.unreadCount === 0 : stateIn(fresh?.items, notificationId) === 'read';
      if (verified) return { notice: { tone: 'success', recheck: false, text: kind === 'readAll' ? 'Server menunjukkan tidak ada notifikasi belum dibaca. Jawaban server tidak sampai, tetapi pembacaan ulang memastikannya.' : 'Notifikasi tercatat sudah dibaca. Jawaban server tidak sampai, tetapi pembacaan ulang memastikannya.' } };
      return { notice: { tone: 'uncertain', recheck: true, text: kind === 'readAll' ? 'Belum dapat dipastikan apakah semua notifikasi sudah ditandai dibaca. Jawaban server tidak sampai dan pembacaan ulang belum memastikannya. Periksa lagi sebelum mengulang.' : 'Belum dapat dipastikan apakah notifikasi sudah ditandai dibaca. Jawaban server tidak sampai dan pembacaan ulang belum memastikannya. Periksa lagi sebelum mengulang.' } };
    }
    return { notice: { tone: 'error', recheck: false, text: describeWriteError(error, kind) } };
  }, [readFresh]);

  const perform = useCallback(async (kind, ids, work) => {
    if (busyRef.current) return { notice: null };
    busyRef.current = true;
    const generation = generationNow();
    setBusy({ kind, notificationId: ids.notificationId });
    setNotice(null);
    let result;
    try {
      result = await work({ generation });
    } catch (error) {
      result = await settleFailure(error, { kind, notificationId: ids.notificationId, generation });
    } finally {
      busyRef.current = false;
    }
    if (generationNow() === generation) {
      refresh(); // this screen's own numbers, from the server
      afterWrite?.(); // and the other view's
    }
    if (mounted.current && generationNow() === generation) {
      setBusy(null);
      if (result.notice) setNotice(result.notice);
    }
    return result;
  }, [refresh, afterWrite, settleFailure]);

  const markRead = useCallback((ids) => perform('read', ids, async ({ generation }) => {
    await api.markNotificationRead({ notificationId: ids.notificationId, generation });
    return { notice: { tone: 'success', recheck: false, text: 'Notifikasi ditandai sudah dibaca.' } };
  }), [api, perform]);

  const markAllRead = useCallback(() => perform('readAll', {}, async ({ generation }) => {
    await api.markAllNotificationsRead({ generation });
    return { notice: { tone: 'success', recheck: false, text: 'Server menandai notifikasi Anda sudah dibaca. Jumlah belum dibaca diperbarui dari server.' } };
  }), [api, perform]);

  const recheck = useCallback(() => {
    refresh();
    afterWrite?.();
  }, [refresh, afterWrite]);

  return { busy, notice, clearNotice: () => setNotice(null), markRead, markAllRead, recheck };
}
