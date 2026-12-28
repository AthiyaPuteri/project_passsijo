import { useCallback, useEffect, useRef } from 'react';
import { create } from 'zustand';
import { useLeaveGuard } from '../../hooks/leaveGuard.js';
import { translate } from '../../i18n/translate.js';
import { getTransferApi, getTransferRecoveryApi, isTransfersEnabled } from '../../services/orderTransport.js';
import { UNRESOLVED_TRANSFERS_KEY, createUnresolvedOrderStore } from '../../services/unresolvedOrderStore.js';
import { onExplicitSignOut, useAuthStore } from '../../stores/useAuthStore.js';
import { selectHidesBalances, usePreferencesStore } from '../../stores/usePreferencesStore.js';
import { newIdempotencyKey } from '../../utils/idempotencyKey.js';
import { formatIDR } from '../../utils/money.js';
import { buildTransferRequest, isTransferRequest, transferFingerprintOf } from '../../utils/transferContract.js';
import { describeTransferFailure } from './fundingModel.js';
import { FUNDING_MESSAGES } from './messages.js';

/**
 * Sends ONE virtual top-up or withdrawal at a time (POST /accounts/{id}/transfers through the guarded transport of orderTransport.js; switched by VITE_ENABLE_TRANSFERS).
 *
 * THE KEY: every new intent gets a new Idempotency-Key. When the answer of an attempt was lost (`uncertain`), the key is KEPT until the outcome is known, and only the same transfer can be sent (again): the server then replays
 * its first answer instead of moving the money twice. Another amount or direction is refused meanwhile. A definite answer (201, a refusal, or the server's receipt of the first send) forgets the key.
 *
 * ONE attempt per session, account and run, for the app and not for the page: the page can not be left while it is sent, and leaving "Dana virtual" and coming back shows it again. A note of it is kept in this tab before it is
 * sent (services/unresolvedOrderStore.js: six hours, one user, forgotten at an explicit sign-out), so it also survives a reload or a new sign-in. The receipt is read (GET only) when the page opens on an uncertain one and by
 * `check`. Once the server has said that it has no receipt, `letGo` asks once more and then forgets the transfer: the customer may not want it any more.
 *
 * Once an outcome is known `onSettled` is called, so the page reads the balance and the history again (a refused transfer is listed as FAILED by the server).
 */
const IDLE = Object.freeze({ status: 'idle', notice: null, intent: null, isChecking: false, canLetGo: false });
const useAttempts = create(() => ({})); // `${generation}:${accountId}:${paperRunId}` -> { status, notice, intent: { key, request } | null, isChecking, canLetGo }
const notes = createUnresolvedOrderStore(undefined, { storageKey: UNRESOLVED_TRANSFERS_KEY, isRequest: isTransferRequest });
onExplicitSignOut(() => {
  notes.clear();
  useAttempts.setState({}, true);
});

const attemptOf = (place) => useAttempts.getState()[place] ?? IDLE;
const update = (place, next) => useAttempts.setState({ [place]: { ...attemptOf(place), ...next } });
const say = (key, values) => translate(FUNDING_MESSAGES, usePreferencesStore.getState().language, key, values);

/** The outcome is known (or is known to be unknown): only for the attempt it is about, not over a later one. */
function settle(place, intent, next) {
  if (next.status !== 'uncertain') notes.remove(intent.key);
  if (attemptOf(place).intent === intent) update(place, next.status === 'uncertain' ? next : { ...next, intent: null });
}
const done = (transfer, words = 'done') => ({ status: 'done', notice: { tone: 'success', text: say(`${words}.${transfer.direction}`, { amount: formatIDR(transfer.amount) }) } });
function failed(error, isResend) {
  const preferences = usePreferencesStore.getState();
  const { uncertain, tone, text, requestId } = describeTransferFailure(error, preferences.language, selectHidesBalances(preferences), isResend);
  return { status: uncertain ? 'uncertain' : 'failed', notice: { tone, text, requestId } };
}

/** Reads the receipt of an uncertain transfer. Without one it stays uncertain; `canLetGo` when the server answered that it never received the request. */
async function look(place, intent, generation, signal) {
  const isOpen = () => { const now = attemptOf(place); return now.status === 'uncertain' && now.intent === intent; }; // sent again meanwhile: that answer settles it
  try {
    const receipt = await getTransferRecoveryApi().getReceipt({ ...intent, generation, signal });
    if (isOpen()) settle(place, intent, receipt.outcome === 'COMPLETED' ? done(receipt.transfer) : failed({ status: receipt.httpStatus, code: receipt.code }, true));
  } catch (error) {
    const isUnknown = error?.code === 'REQUEST_NOT_FOUND';
    if (isOpen() && !signal?.aborted) update(place, { canLetGo: isUnknown, notice: { tone: 'uncertain', text: say(isUnknown ? 'uncertain.unknown' : 'uncertain.unread') } });
  }
}

/** A transfer without an answer. The question is asked although a note is kept: the note survives a reload, not closing the tab, and the browser does not say which of the two it is. */
export const hasOpenTransfer = () => {
  const session = `${useAuthStore.getState().generation}:`;
  return Object.entries(useAttempts.getState()).some(([place, { intent }]) => place.startsWith(session) && intent !== null);
};

/** Tests only: forget the attempts in memory, as loading the page again does. */
export const resetTransferForTests = () => useAttempts.setState({}, true);

/** @param {{ target: { accountId: number, paperRunId: number } | null, onSettled?: () => void }} options `target`: the account and run on screen */
export function useTransfer({ target, onSettled }) {
  const enabled = isTransfersEnabled();
  const generation = useAuthStore((state) => state.generation);
  const userId = useAuthStore((state) => state.user?.userId ?? null);
  const accountId = target?.accountId ?? null;
  const paperRunId = target?.paperRunId ?? null;
  const place = accountId === null || paperRunId === null ? null : `${generation}:${accountId}:${paperRunId}`;
  const { status, notice, intent, isChecking, canLetGo } = useAttempts((all) => all[place] ?? IDLE);
  useLeaveGuard(status === 'sending' ? 'sending' : null);
  const settled = useRef(onSettled);

  useEffect(() => {
    settled.current = onSettled;
  }, [onSettled]);

  const before = useRef(status);
  useEffect(() => {
    const wasOpen = before.current === 'sending' || before.current === 'uncertain';
    if (wasOpen && before.current !== status && ['done', 'failed', 'uncertain'].includes(status)) settled.current?.();
    before.current = status;
  }, [status]);

  useEffect(() => {
    if (!enabled || place === null) return undefined;
    if (attemptOf(place).intent === null) {
      const { record, expired } = notes.lookup({ userId, accountId, runId: paperRunId });
      if (record !== null) update(place, { status: 'uncertain', notice: { tone: 'uncertain', text: say('uncertain') }, intent: { key: record.key, request: record.request } });
      else if (expired !== null) update(place, { ...IDLE, notice: { tone: 'uncertain', text: say('uncertain.expired') } });
    }
    const { status: now, intent: open } = attemptOf(place);
    const reading = new AbortController();
    if (now === 'uncertain') look(place, open, generation, reading.signal);
    return () => {
      reading.abort();
      if (['done', 'failed'].includes(attemptOf(place).status)) update(place, IDLE); // an outcome does not outlive the page; an open transfer and a warning do
    };
  }, [enabled, place, generation, userId, accountId, paperRunId]);

  const send = useCallback(async (input) => {
    const { status: now, intent: open } = attemptOf(place);
    if (!enabled || place === null || now === 'sending') return { ok: false };
    const built = buildTransferRequest(input);
    if (!built.ok) return { ok: false };
    const { request } = built;
    if (open !== null && transferFingerprintOf(open.request) !== transferFingerprintOf(request)) return { ok: false }; // the first one is not settled: another amount could move money on top of it
    const intent = open ?? { key: newIdempotencyKey(), request };
    notes.save({ ...intent, label: '', userId });
    update(place, { status: 'sending', notice: null, intent, canLetGo: false });
    try {
      const { transfer, replayed } = await getTransferApi().createTransfer({ request, idempotencyKey: intent.key, generation });
      settle(place, intent, done(transfer, replayed ? 'replayed' : 'done'));
      return { ok: true };
    } catch (error) {
      settle(place, intent, failed(error, open !== null));
      return { ok: false };
    }
  }, [enabled, place, generation, userId]);

  const clear = useCallback(() => {
    if (place !== null && attemptOf(place).intent === null) update(place, IDLE);
  }, [place]);

  const check = useCallback(async () => {
    const { status: now, intent: open, isChecking: isBusy } = attemptOf(place);
    if (now !== 'uncertain' || isBusy) return;
    update(place, { isChecking: true });
    await look(place, open, generation);
    update(place, { isChecking: false });
  }, [place, generation]);

  const letGo = useCallback(async () => {
    const { intent: open } = attemptOf(place);
    await check(); // the first send may have arrived after all
    const now = attemptOf(place);
    if (now.status !== 'uncertain' || now.intent !== open || !now.canLetGo) return;
    notes.remove(open.key);
    update(place, { ...IDLE, notice: { tone: 'info', text: say('uncertain.released') } });
  }, [check, place]);

  return { enabled, status, notice, retryInput: status === 'uncertain' ? intent.request : null, isChecking, canLetGo, send, check, letGo, clear };
}
