import { useMemo } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getSupportApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeCase, describeSupportError, SUPPORT_PAGE_SIZE } from './supportModel.js';

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/**
 * The data of the list "Pertanyaan saya" (Batch 19b): GET /support/cases?page&pageSize, ONE page, newest first. The total is the server's (`total`), never the length of this page.
 * A case belongs to the USER, so the read is keyed by the page AND by the authentication generation: changing either aborts the read and clears its data (nothing of an old user, or an old page, is shown for
 * a moment), and an answer for another page or another session is dropped. No search, sort or filter (the contract has none), no timer, no polling, no cache, nothing in browser storage.
 *
 * @param {{ page: number }} input the page of the address (utils/pageParam.js)
 */
export function useSupportCases({ page }) {
  const api = getSupportApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const read = useReadResource(({ signal }) => api.listCases({ page, pageSize: SUPPORT_PAGE_SIZE, signal }), {
    key: `support:cases:${page}`,
    context: authContext,
    getContext: authContextNow,
  });

  return useMemo(() => {
    const base = { stale: false, error: null, retry: read.refresh, retrying: read.isLoading };
    if (read.error && !read.hasLoaded) return { ...base, status: 'error', error: read.error, errorMessage: describeSupportError(read.error), data: null };
    if (!read.hasLoaded) return { ...base, status: 'loading', data: null };
    const { items, pageSize, total } = read.data;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const data = { rows: items.map(describeCase), page, pageCount, total, from: items.length > 0 ? (page - 1) * pageSize + 1 : 0, to: items.length > 0 ? (page - 1) * pageSize + items.length : 0 };
    let status = 'ready';
    let reason = null;
    if (total === 0) {
      status = 'empty';
      reason = 'none';
    } else if (items.length === 0) {
      status = 'empty';
      reason = 'range';
    }
    return { ...base, status, reason, stale: read.isStale, data };
  }, [read, page]);
}
