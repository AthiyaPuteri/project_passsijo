import { useMemo } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getMarketApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { useLanguage } from '../../i18n/index.js';
import { translate } from '../../i18n/translate.js';
import { isPriceOld } from '../../utils/priceChange.js';
import { MARKET_MESSAGES } from './messages.js';

/** How many instruments the strip draws; the rest are counted ("dan N lainnya") and are on the Pantauan page (a later batch). The contract allows 50 per list and 10 lists. */
export const TICKER_MAX = 20;

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;
const SUSPENDED_KEY = { SUSPENDED: 'status.short.SUSPENDED', DELISTED: 'status.DELISTED' };

/**
 * The data of the Pantauan strip (Batch 10d): ONE read, GET /watchlists, which already carries each list's items and the newest quote of each. So the strip costs one request
 * (not one per instrument), reads nothing else, writes nothing, and keeps nothing: it is aborted when the session changes and forgotten when the layout goes. No timer.
 *
 * The contract does not say which list is "the" Pantauan: a user may have up to 10. The strip shows the instruments of ALL of them, oldest list first, each instrument once;
 * `ids` says whether an instrument is on any of them (MKT-12). An item has no previous close or change: the strip says the change is not available.
 *
 * @returns {{ status: 'loading' | 'error' | 'empty' | 'ready', data: { items: object[], more: number } | null, ids: Set<number> | null, stale: boolean, error: any, retry: () => void, retrying?: boolean }}
 */
export function usePantauan() {
  const api = getMarketApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const lists = useReadResource(({ signal }) => api.listWatchlists({ signal }), { key: 'pantauan:lists', context: authContext, getContext: authContextNow });
  const language = useLanguage();

  return useMemo(() => {
    const base = { stale: false, error: null, retry: lists.refresh };
    if (lists.error && !lists.hasLoaded) return { ...base, status: 'error', data: null, ids: null, error: lists.error, retrying: lists.isLoading };
    if (!lists.hasLoaded) return { ...base, status: 'loading', data: null, ids: null };

    const seen = new Map();
    for (const list of lists.data) for (const item of list.items) if (!seen.has(item.instrumentId)) seen.set(item.instrumentId, item);
    const all = [...seen.values()];
    const ids = new Set(seen.keys());
    const shown = all.slice(0, TICKER_MAX).map((item) => ({
      id: item.instrumentId,
      symbol: item.symbol,
      name: item.name,
      last: item.quote ? item.quote.lastPrice : null,
      observedAt: item.quote ? item.quote.observedAt : null,
      stale: isPriceOld(item.quote),
      suspended: Object.hasOwn(SUSPENDED_KEY, item.status) ? translate(MARKET_MESSAGES, language, SUSPENDED_KEY[item.status]) : null,
    }));
    const stale = lists.isStale;
    if (shown.length === 0) return { ...base, status: 'empty', data: null, ids, stale };
    return { ...base, status: 'ready', data: { items: shown, more: all.length - shown.length }, ids, stale };
  }, [lists, language]);
}
