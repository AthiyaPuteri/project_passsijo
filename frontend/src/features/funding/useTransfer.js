import { useCallback, useEffect, useRef } from 'react';
import { create } from 'zustand';
import { useLeaveGuard } from '../../hooks/leaveGuard.js';
import { useLanguage } from '../../i18n/index.js';
import { translate } from '../../i18n/translate.js';
import { getTransferApi, isTransfersEnabled } from '../../services/orderTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { usePreferencesStore } from '../../stores/usePreferencesStore.js';
import { newIdempotencyKey } from '../../utils/idempotencyKey.js';
import { formatIDR } from '../../utils/money.js';
import { buildTransferRequest, transferFingerprintOf } from '../../utils/transferContract.js';
import { describeTransferFailure } from './fundingModel.js';
import { FUNDING_MESSAGES } from './messages.js';

/**
 * Sends ONE virtual top-up or withdrawal at a time (POST /accounts/{id}/transfers through the guarded transport of orderTransport.js; switched by VITE_ENABLE_TRANSFERS).
 *
 * THE KEY: every new intent gets a new Idempotency-Key. When the answer of an attempt was lost (`uncertain`), the key is KEPT for that intent: sending the same account, run, direction and amount again replays the
 * server's first answer instead of moving the money twice. Any definite answer (201 or a refusal) forgets it. The attempt belongs to the authentication generation it started under; the transport sends nothing for an older one.
 *
 * ONE attempt for the app, not for the page: the page can not be left while it is sent, and leaving "Dana virtual" while it is uncertain and coming back shows it again, with its key.
 * shortcut: a reload of the browser forgets it, after the browser asked on whatever page this is (src/app/LeaveGuard.jsx; the history says whether it went through); keep it in sessionStorage like services/unresolvedOrderStore.js when that is not enough.
 *
 * After every answer `onSettled` is called, so the page reads the balance and the history again (a refused transfer is listed as FAILED by the server).
 */
const IDLE = Object.freeze({ status: 'idle', notice: null, retry: null, intent: null, generation: null });
const useAttempt = create(() => IDLE);

/** The attempt, unless it belongs to an earlier session. */
const currentOf = (attempt, generation) => (attempt.generation === generation ? attempt : IDLE);

/** A key is kept that a reload would lose. */
export const hasOpenTransfer = () => currentOf(useAttempt.getState(), useAuthStore.getState().generation).intent !== null;

/** Tests only: forget the attempt, as loading the page again does. */
export const resetTransferForTests = () => useAttempt.setState(IDLE);

/** @param {{ onSettled?: () => void }} [options] */
export function useTransfer({ onSettled } = {}) {
  const language = useLanguage();
  const enabled = isTransfersEnabled();
  const generation = useAuthStore((state) => state.generation);
  const { status, notice, retry } = currentOf(useAttempt(), generation);
  useLeaveGuard(status === 'sending' ? 'sending' : null);
  const settled = useRef(onSettled);

  useEffect(() => {
    settled.current = onSettled;
  }, [onSettled]);

  const wasSending = useRef(false);
  useEffect(() => {
    if (wasSending.current && status !== 'sending') settled.current?.();
    wasSending.current = status === 'sending';
  }, [status]);

  useEffect(() => () => {
    if (useAttempt.getState().intent === null) useAttempt.setState(IDLE); // a key that is still kept outlives the page, also when its notice was closed
  }, []);

  const send = useCallback(async (input) => {
    const { status: now, intent: last } = currentOf(useAttempt.getState(), generation);
    if (!enabled || now === 'sending') return { ok: false };
    const built = buildTransferRequest(input);
    if (!built.ok) return { ok: false };
    const { request } = built;
    const fingerprint = transferFingerprintOf(request);
    const intent = last?.fingerprint === fingerprint ? last : { fingerprint, key: newIdempotencyKey() };
    useAttempt.setState({ status: 'sending', notice: null, retry: null, intent, generation });
    const settle = (next) => {
      if (useAttempt.getState().intent === intent) useAttempt.setState(next); // not over the attempt of a later session
    };
    const say = (name, values) => translate(FUNDING_MESSAGES, language, name, values);
    try {
      const { transfer, replayed } = await getTransferApi().createTransfer({ request, idempotencyKey: intent.key, generation });
      settle({ status: 'done', intent: null, notice: { tone: 'success', text: say(`${replayed ? 'replayed' : 'done'}.${transfer.direction}`, { amount: formatIDR(transfer.amount) }) } });
      return { ok: true };
    } catch (error) {
      const { uncertain: isLost, tone, text, requestId } = describeTransferFailure(error, language, usePreferencesStore.getState().maskBalances);
      const uncertain = isLost || (last === intent && error?.status === 401); // an expired sign-in says nothing about the FIRST send of this key
      settle({ status: uncertain ? 'uncertain' : 'failed', intent: uncertain ? intent : null, retry: uncertain ? input : null, notice: { tone, text, requestId } });
      return { ok: false };
    }
  }, [enabled, generation, language]);

  const clear = useCallback(() => {
    if (useAttempt.getState().status !== 'sending') useAttempt.setState({ status: 'idle', notice: null, retry: null });
  }, []);

  return { enabled, status, notice, retryInput: retry, send, clear };
}
