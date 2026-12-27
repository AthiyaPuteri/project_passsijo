import { useEffect } from 'react';
import { getAccountWriteApi } from '../services/accountWriteSetup.js';
import { getSettingsApi } from '../services/readTransport.js';
import { useAuthStore } from '../stores/useAuthStore.js';
import { usePreferencesStore } from '../stores/usePreferencesStore.js';

/** The preferences of the store that the server keeps too (GET and PUT /me/preferences), under their names there. */
const fromServer = (saved) => ({ theme: saved.theme.toLowerCase(), language: saved.languageCode, maskBalances: saved.hideBalances, compactLayout: saved.compactLayout });
const TO_SERVER = {
  theme: (value) => ({ theme: value.toUpperCase() }),
  language: (value) => ({ languageCode: value }),
  maskBalances: (value) => ({ hideBalances: value }),
  compactLayout: (value) => ({ compactLayout: value }),
};

/**
 * Keeps theme, language, hidden balances and compact layout the same on every device of the user. After sign-in the saved choices are read and used, unless the user never saved any (this browser's choices then stay) or
 * changed one while they were on their way. Every change after that is saved, one after the other. The browser keeps its own copy (usePreferencesStore), so a failed read or save is silent and changes nothing on the screen.
 *
 * shortcut: a change whose save failed is not sent again, so the next sign-in brings the older choice back; keep the unsaved ones when somebody notices.
 */
export function usePreferenceSync() {
  const generation = useAuthStore((state) => (state.status === 'authenticated' ? state.generation : null));
  useEffect(() => {
    if (generation === null) return undefined;
    const reading = new AbortController();
    let applying = false;
    let queue = Promise.resolve();
    const unsubscribe = usePreferencesStore.subscribe((state, before) => {
      const changed = Object.keys(TO_SERVER).filter((key) => state[key] !== before[key]);
      if (applying || changed.length === 0) return;
      reading.abort();
      const preferences = Object.assign({}, ...changed.map((key) => TO_SERVER[key](state[key])));
      queue = queue.then(() => getAccountWriteApi().savePreferences({ preferences, generation })).catch(() => {});
    });
    getSettingsApi().getPreferences({ signal: reading.signal }).then((saved) => {
      if (reading.signal.aborted || saved.updatedAt === null) return;
      applying = true;
      usePreferencesStore.getState().setPreferences(fromServer(saved));
      applying = false;
    }).catch(() => {});
    return () => {
      reading.abort();
      unsubscribe();
    };
  }, [generation]);
}
