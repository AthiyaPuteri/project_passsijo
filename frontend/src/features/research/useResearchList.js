import { useMemo } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getResearchApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeResearchError, describeResearchItem, RESEARCH_PAGE_SIZE } from './researchModel.js';

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/**
 * The data of the research list (Batch 20b): GET /research?[documentType][&symbol]&page&pageSize, ONE page, newest publication first. The total is the server's (`total`), never the length of this page. A document belongs to what THIS
 * reader may read, so the read is keyed by the filters, the page AND the authentication generation: changing any of them aborts the read and clears its data, and an answer for another page or session is dropped. No search, sort or other
 * filter (the contract has none), no timer, no polling, no cache, nothing in browser storage.
 *
 * @param {{ documentType: string | null, symbol: string | null, page: number }} input the filters of the address (utils/researchFilters.js)
 */
export function useResearchList({ documentType, symbol, page }) {
  const api = getResearchApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const read = useReadResource(({ signal }) => api.listResearch({ documentType, symbol, page, pageSize: RESEARCH_PAGE_SIZE, signal }), {
    key: `research:list:${documentType ?? '-'}:${symbol ?? '-'}:${page}`,
    context: authContext,
    getContext: authContextNow,
  });

  return useMemo(() => {
    const base = { stale: false, error: null, retry: read.refresh, retrying: read.isLoading };
    if (read.error && !read.hasLoaded) return { ...base, status: 'error', error: read.error, errorMessage: describeResearchError(read.error), data: null };
    if (!read.hasLoaded) return { ...base, status: 'loading', data: null };
    const { items, pageSize, total } = read.data;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const data = { rows: items.map(describeResearchItem), page, pageCount, total, from: items.length > 0 ? (page - 1) * pageSize + 1 : 0, to: items.length > 0 ? (page - 1) * pageSize + items.length : 0 };
    let status = 'ready';
    let reason = null;
    if (total === 0) {
      status = 'empty';
      reason = documentType !== null || symbol !== null ? 'filtered' : 'none';
    } else if (items.length === 0) {
      status = 'empty';
      reason = 'range';
    }
    return { ...base, status, reason, stale: read.isStale, data };
  }, [read, page, documentType, symbol]);
}
