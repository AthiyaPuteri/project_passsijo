import { createContext, useContext } from 'react';

/**
 * The Pantauan of the signed-in customer, as the layout read it ONCE (usePantauan): the strip draws it, and Pasar and Detail saham ask it whether an instrument is on it.
 * It holds the section state only (no data of its own, no store): it is gone with the layout, and so with the session. Without a provider (a test, or a screen
 * outside the customer layout) nothing is known.
 */
export const PantauanContext = createContext(null);

/**
 * The ids of the instruments on the Pantauan, or null when that is not known (still loading, failed, or no provider). An EMPTY set means the Pantauan was read and is empty,
 * so "not on it" is a fact; null means "do not say".
 * @returns {Set<number> | null}
 */
export function useWatchedIds() {
  const section = useContext(PantauanContext);
  return section && (section.status === 'ready' || section.status === 'empty') ? section.ids : null;
}

/**
 * Asks the layout to read the Pantauan again (Batch 17b): the one invalidation after a watchlist write, so the strip and the "on the Pantauan" marks of Pasar and Detail saham never keep
 * the answer from before the write. Null when there is no provider (a test, or a screen outside the customer layout): then there is nothing to refresh.
 * @returns {(() => unknown) | null}
 */
export function usePantauanRefresh() {
  const section = useContext(PantauanContext);
  return section && typeof section.retry === 'function' ? section.retry : null;
}
