import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isAbortError } from '../../services/appError.js';
import { getSupportWriteApi } from '../../services/supportWriteSetup.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { checkReplyDraft, describeWriteFailure, hasSameCustomerMessage } from './supportModel.js';

const generationNow = () => useAuthStore.getState().generation;
const fresh = (generation) => ({ generation, text: '', phase: 'idle', errors: {}, notice: null, kind: null, sent: false, focusSeq: 0 });

/**
 * The reply on one case (Batch 19c): the text, its check, ONE POST /support/cases/{caseId}/messages per intent, and what is honest after it. The text lives here, in memory only, and belongs to the case AND the authentication generation:
 * another user or another case starts with an empty box.
 *
 *   success     the server answered 201: the draft is cleared and `reload()` reads the case again, so the thread on screen is the SERVER's (nothing is added to it here, no message id is made up)
 *   uncertain   the POST was not answered: NOTHING is sent again; the case is READ and the thread reloaded; the notice says whether a message with the same words is there, and that this is not proof (the customer may have written the same twice)
 *   409 CASE_CLOSED   the case is read again (it shows as finished and the form goes away); no new case is opened for the customer
 *   404         the case is read again (it shows as not found)
 *
 * @param {{ caseId: number, reload: () => void }} options `reload` reads the case again for the screen (the case hook's retry)
 */
export function useReplySupportCase({ caseId, reload }) {
  const generation = useAuthStore((state) => state.generation);
  const [state, setState] = useState(() => fresh(generation));
  const view = state.generation === generation ? state : fresh(generation);
  const busy = useRef(false);
  const mounted = useRef(true);
  const controller = useRef(null);
  const latest = useRef(view);
  useLayoutEffect(() => {
    latest.current = view;
  });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, []);

  const patch = useCallback((changes, forGeneration) => {
    if (!mounted.current || generationNow() !== forGeneration) return;
    setState((previous) => ({ ...(previous.generation === forGeneration ? previous : fresh(forGeneration)), ...changes }));
  }, []);

  const setText = useCallback((text) => {
    const gen = generationNow();
    setState((previous) => {
      const base = previous.generation === gen ? previous : fresh(gen);
      return base.phase === 'submitting' ? base : { ...base, text, errors: {}, sent: false };
    });
  }, []);

  /** After an unclear reply: READ the case (and the screen reads it again); say what the thread shows, as evidence. */
  const reconcile = useCallback(async (gen, text) => {
    controller.current?.abort();
    controller.current = new AbortController();
    try {
      const found = await getSupportWriteApi().checkCase({ caseId, generation: gen, signal: controller.current.signal });
      const same = hasSameCustomerMessage(found.messages, text);
      patch({ notice: same
        ? 'Status pengiriman balasan belum dapat dipastikan. Percakapan sudah dimuat ulang dan ada pesan Anda dengan isi yang sama, tetapi itu belum tentu kiriman ini. Periksa sebelum mengirim lagi.'
        : 'Status pengiriman balasan belum dapat dipastikan. Percakapan sudah dimuat ulang dan belum ada pesan Anda dengan isi yang sama. Anda dapat mengirim lagi, tetapi periksa dulu.' }, gen);
      reload();
    } catch (error) {
      if (isAbortError(error)) return;
      patch({ notice: 'Status pengiriman balasan belum dapat dipastikan, dan percakapan belum dapat dimuat ulang. Muat ulang dulu sebelum mengirim lagi.' }, gen);
    }
  }, [caseId, patch, reload]);

  const submit = useCallback(async () => {
    const current = latest.current;
    if (busy.current || current.phase === 'submitting') return;
    const gen = generationNow();
    const errors = checkReplyDraft(current.text);
    if (Object.keys(errors).length > 0) {
      patch({ errors, notice: null, kind: null, focusSeq: current.focusSeq + 1 }, gen);
      return;
    }
    busy.current = true;
    const text = current.text;
    patch({ phase: 'submitting', errors: {}, notice: null, kind: null, sent: false }, gen);
    try {
      await getSupportWriteApi().replyCase({ caseId, body: text, generation: gen });
      if (!mounted.current || generationNow() !== gen) return;
      patch({ text: '', phase: 'idle', sent: true }, gen);
      reload();
    } catch (error) {
      if (!mounted.current || generationNow() !== gen) return;
      const words = describeWriteFailure(error, { what: 'reply' });
      if (words.kind === 'uncertain') {
        patch({ phase: 'idle', kind: 'uncertain', notice: words.text }, gen);
        await reconcile(gen, text);
      } else {
        patch({ phase: 'idle', kind: words.kind, notice: words.text }, gen);
        if (words.kind === 'closed' || words.kind === 'missing') reload();
      }
    } finally {
      busy.current = false;
    }
  }, [caseId, patch, reload, reconcile]);

  return { text: view.text, phase: view.phase, errors: view.errors, notice: view.notice, kind: view.kind, sent: view.sent, focusSeq: view.focusSeq, setText, submit };
}
