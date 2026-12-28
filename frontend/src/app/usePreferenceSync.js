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

let applying = false; // a change made by this file is not a choice of the user
function apply(change) {
  applying = true;
  change();
  applying = false;
}

/**
 * Keeps theme, language, hidden balances and compact layout the same on every device of the user. After sign-in the saved choices are read and used, unless the user never saved any (this browser's choices then stay) or
 * changed that one while they were on their way. Every change after that is saved, one after the other. The browser keeps its own copy (usePreferencesStore), so a failed read or save is silent.
 *
 * Balances stay hidden until the read answers: this browser's copy may be the choice of the person who used it before. After a failed read they stay hidden until the eye button is pressed.
 *
 * shortcut: a change whose save failed is not sent again, so the next sign-in brings the older choice back; keep the unsaved ones when somebody notices.
 */
export function usePreferenceSync() {
  const generation = useAuthStore((state) => (state.status === 'authenticated' ? state.generation : null));
  useEffect(() => {
    if (generation === null) return undefined;
    const reading = new AbortController();
    const chosen = new Set(); // changed here since sign-in: the answer of the read is older than these
    let queue = Promise.resolve();
    apply(() => usePreferencesStore.setState({ isMaskUnknown: true }));
    const unsubscribe = usePreferencesStore.subscribe((state, before) => {
      // The eye button while the choice is unknown shows the balances: a choice, also when the browser's copy already said so.
      const revealed = before.isMaskUnknown && !state.isMaskUnknown;
      const changed = Object.keys(TO_SERVER).filter((key) => state[key] !== before[key] || (key === 'maskBalances' && revealed));
      if (applying || changed.length === 0) return;
      changed.forEach((key) => chosen.add(key));
      const preferences = Object.assign({}, ...changed.map((key) => TO_SERVER[key](state[key])));
      queue = queue.then(() => getAccountWriteApi().savePreferences({ preferences, generation })).catch(() => {});
    });
    getSettingsApi().getPreferences({ signal: reading.signal }).then((saved) => {
      if (reading.signal.aborted) return;
      apply(() => {
        if (saved.updatedAt === null) usePreferencesStore.setState({ isMaskUnknown: false });
        else usePreferencesStore.getState().setPreferences(Object.fromEntries(Object.entries(fromServer(saved)).filter(([key]) => !chosen.has(key))));
      });
    }).catch(() => {});
    return () => {
      reading.abort();
      unsubscribe();
      apply(() => usePreferencesStore.setState({ isMaskUnknown: false }));
    };
  }, [generation]);
}
