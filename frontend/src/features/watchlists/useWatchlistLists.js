import { useMemo } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getMarketApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/**
 * The watchlists of the signed-in customer, READ (Batch 17b): ONE read, GET /watchlists, which carries each list with its items and newest quotes. A list belongs to the USER, so the read
 * is keyed by the authentication generation only (not by account or run): when the session changes the read is aborted, its data cleared, and a late answer is dropped. No timer, no cache.
 * `readFresh` is the same GET, outside the hook's state: the read-back that settles what an unanswered write did (the caller decides what to do with the answer).
 *
 * @returns {{ status: 'loading' | 'error' | 'ready', lists: object[] | null, error: any, stale: boolean, retrying: boolean, refresh: () => Promise<void>, readFresh: (signal?: AbortSignal) => Promise<object[]> }}
 */
export function useWatchlistLists() {
  const api = getMarketApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const read = useReadResource(({ signal }) => api.listWatchlists({ signal }), { key: 'watchlists:lists', context: authContext, getContext: authContextNow });
  return useMemo(() => {
    const base = { error: read.error, stale: read.isStale, retrying: read.isLoading, refresh: read.refresh, readFresh: (signal) => api.listWatchlists({ signal }) };
    if (read.hasLoaded) return { ...base, status: 'ready', lists: read.data };
    if (read.error) return { ...base, status: 'error', lists: null };
    return { ...base, status: 'loading', lists: null };
  }, [read, api]);
}
