import { useCallback, useRef, useState } from 'react';
import { useLanguage } from '../../i18n/index.js';
import { translate } from '../../i18n/translate.js';
import { getAccountWriteApi } from '../../services/accountWriteSetup.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeRequestError } from './documentModel.js';
import { DOCUMENT_MESSAGES } from './messages.js';

const generationNow = () => useAuthStore.getState().generation;

/**
 * "Minta laporan": asks for the statement of one finished month, one request at a time, and reads the list again. Asking twice for the same month gives the same document (the contract), so nothing has to be remembered.
 * An answer for a session that is gone is dropped.
 *
 * @param {{ accountId: number | null, reload: () => unknown }} options
 */
export function useStatementRequest({ accountId, reload }) {
  const language = useLanguage();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const running = useRef(false);

  const request = useCallback(async ({ paperRunId, month, label }) => {
    if (running.current) return;
    running.current = true;
    const generation = generationNow();
    setBusy(true);
    setNotice(null);
    let next;
    try {
      const { data } = await getAccountWriteApi().requestStatement({ accountId, paperRunId, month, generation });
      next = { tone: data.alreadyThere ? 'info' : 'success', text: translate(DOCUMENT_MESSAGES, language, data.alreadyThere ? 'request.there' : 'request.asked', { month: label }) };
    } catch (error) {
      next = describeRequestError(error, language);
    }
    running.current = false;
    if (generationNow() !== generation) return;
    reload();
    setBusy(false);
    setNotice(next);
  }, [accountId, reload, language]);

  return { busy, notice, request, clearNotice: () => setNotice(null) };
}
