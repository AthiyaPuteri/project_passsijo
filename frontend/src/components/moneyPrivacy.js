import { createContext } from 'react';

/** `{ hidden, toggle }` on a page whose balances can be hidden (app/BalancePrivacy.jsx), otherwise null. MoneyText and BalanceToggle read it. */
export const MoneyPrivacyContext = createContext(null);
