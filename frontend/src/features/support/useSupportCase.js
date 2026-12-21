import { useMemo } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getSupportApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeCaseDetail, describeSupportError, isCaseMissing } from './supportModel.js';

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/**
 * The data of one case (Batch 19b): GET /support/cases/{caseId} with its messages. The read is keyed by the case AND by the authentication generation: going from case X to case Y, or to another user, aborts the read and
 * clears it, and an answer for another case (the service refuses it) or another session is dropped. A 404 is "not found" and says nothing more: a case that does not exist and the case of another customer answer the same
 * and are drawn the same. No timer, no polling (the contract has no push), no cache, nothing in browser storage. "Muat ulang" is the only way to ask again.
 *
 * @param {number} caseId a valid id (the route has checked it)
 */
export function useSupportCase(caseId) {
  const api = getSupportApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const read = useReadResource(({ signal }) => api.getCase({ caseId, signal }), {
    key: `support:case:${caseId}`,
    context: authContext,
    getContext: authContextNow,
  });

  return useMemo(() => {
    const base = { stale: false, error: null, retry: read.refresh, retrying: read.isLoading };
    if (read.error && !read.hasLoaded) {
      if (isCaseMissing(read.error)) return { ...base, status: 'missing', error: read.error, data: null };
      return { ...base, status: 'error', error: read.error, errorMessage: describeSupportError(read.error), data: null };
    }
    if (!read.hasLoaded) return { ...base, status: 'loading', data: null };
    return { ...base, status: 'ready', stale: read.isStale, data: describeCaseDetail(read.data) };
  }, [read]);
}
