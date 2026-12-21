import { useReadResource } from '../../hooks/useReadResource.js';
import { getStaffSummaryApi } from '../../services/staffServices.js';
import { useAuthStore } from '../../stores/useAuthStore.js';

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/**
 * The "needs attention" list of the staff landing page (Batch 21b): ONE read of GET /staff/ops/status, made only when `enabled` (the user holds a grant that route accepts), keyed by the authentication generation: another session
 * aborts the read and clears the data, and a late answer of an old session is dropped. No timer, no polling, no cache, nothing in browser storage; `retry` is the only way to ask again. `status`: 'off' | 'loading' | 'error' | 'ready'.
 * @param {{ enabled: boolean }} options
 */
export function useStaffAttention({ enabled }) {
  const context = useAuthStore((state) => `auth:${state.generation}`);
  const read = useReadResource(({ signal }) => getStaffSummaryApi().getAttention({ signal }), { key: 'staff:attention', enabled, context, getContext: authContextNow });
  const base = { data: read.data, error: read.error, retry: read.refresh, retrying: read.isLoading && read.error !== null, stale: read.isStale };
  if (!enabled) return { ...base, status: 'off' };
  if (read.error?.status === 403) return { ...base, data: null, stale: false, status: 'error' }; // the grant is gone or the code step is not done (Batch 21g): nothing of the older answer stays on the screen as "stale"
  if (read.hasLoaded) return { ...base, status: 'ready' };
  if (read.error) return { ...base, status: 'error' };
  return { ...base, status: 'loading' };
}
