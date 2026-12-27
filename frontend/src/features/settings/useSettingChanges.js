import { useCallback, useRef, useState } from 'react';
import { useLanguage } from '../../i18n/index.js';
import { translate } from '../../i18n/translate.js';
import { getAccountWriteApi } from '../../services/accountWriteSetup.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { SETTINGS_MESSAGES } from './messages.js';
import { describeChangeError } from './settingsModel.js';

const generationNow = () => useAuthStore.getState().generation;

/**
 * The changes of "Notifikasi & izin": one switch, or one consent, at a time. Whatever the outcome, the lists are read again and only then the control is free: the screen shows what the server has, also when its answer
 * was lost. A session that changed meanwhile is silent.
 *
 * @param {() => Promise<unknown>} refresh reads the switches and the consents again
 */
export function useSettingChanges(refresh) {
  const language = useLanguage();
  const [busy, setBusy] = useState(null); // { id, enabled }: what was pressed and what it becomes
  const [notice, setNotice] = useState(null);
  const running = useRef(false);

  const send = useCallback(async (pressed, write, done) => {
    if (running.current) return;
    running.current = true;
    const generation = generationNow();
    setBusy(pressed);
    setNotice(null);
    let next = done;
    try {
      await write(generation);
    } catch (error) {
      next = error?.outcomeUncertain ? { tone: 'uncertain', text: translate(SETTINGS_MESSAGES, language, 'change.unsure') } : { tone: 'error', text: describeChangeError(error, language) };
    }
    if (generationNow() === generation) await refresh();
    running.current = false;
    if (generationNow() !== generation) return;
    setBusy(null);
    setNotice(next);
  }, [refresh, language]);

  const onSwitch = useCallback((channel, category, enabled) => send(
    { id: `${category}:${channel}`, enabled },
    (generation) => getAccountWriteApi().changeNotification({ category, channel, enabled, generation }),
    null, // the switch itself says it
  ), [send]);

  const onConsent = useCallback((consent) => send(
    { id: consent.id },
    (generation) => getAccountWriteApi().decideConsent({ purposeCode: consent.id, version: consent.version, action: consent.change, generation }),
    { tone: 'success', text: translate(SETTINGS_MESSAGES, language, `notice.${consent.change}`) },
  ), [send, language]);

  return { busy, notice, onSwitch, onConsent, onDismissNotice: () => setNotice(null) };
}
