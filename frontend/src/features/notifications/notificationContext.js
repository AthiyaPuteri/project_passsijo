import { createContext, useContext } from 'react';

/**
 * The notifications of the signed-in customer as the layout read them ONCE (useNotificationFeed): the bell and its panel draw it, and the Notifications page asks it to read again after it changes something (and is told when
 * the bell changed something). It holds state only: nothing is kept outside the layout, so it is gone with the session. Without a provider (a test, a screen outside the customer layout) nothing is known and nothing is shared.
 */
export const NotificationFeedContext = createContext(null);

/** @returns {{ section: object, revision: number, refresh: () => unknown, writes: object } | null} */
export const useNotificationFeedContext = () => useContext(NotificationFeedContext);
