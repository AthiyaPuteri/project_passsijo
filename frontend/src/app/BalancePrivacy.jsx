import { useMemo } from 'react';
import { MoneyPrivacyContext } from '../components/moneyPrivacy.js';
import { selectHidesBalances, usePreferencesStore } from '../stores/usePreferencesStore.js';

/** The pages inside can hide their balances with the eye button (BalanceToggle). The choice is kept in this browser. */
export function BalancePrivacy({ children }) {
  const hidden = usePreferencesStore(selectHidesBalances);
  const setPreferences = usePreferencesStore((state) => state.setPreferences);
  const value = useMemo(() => ({ hidden, toggle: () => setPreferences({ maskBalances: !hidden }) }), [hidden, setPreferences]);
  return <MoneyPrivacyContext.Provider value={value}>{children}</MoneyPrivacyContext.Provider>;
}
