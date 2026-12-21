import { useReadResource } from '../../hooks/useReadResource.js';
import { getOnboardingApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/**
 * The cash of the account that was just confirmed (GET /accounts/{id}/cash for its active run): the ONLY source of the balance the activation screen shows (D-10). It reads only for an account the SERVER listed, keyed by the authentication
 * generation. A balance that could not be read is "not readable yet", never a default and never a figure from the design.
 * @param {{ accountId: number, paperRunId: number } | null} target the account and run, or null (nothing is read)
 * @returns {{ status: 'idle' | 'loading' | 'error' | 'ready', cash: { settledCash: string, buyingPower: string, asOf: string } | null, refresh: () => Promise<void> }}
 */
export function useActivationCash(target) {
  const api = getOnboardingApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const key = target === null ? 'onboarding:cash:none' : `onboarding:cash:${target.accountId}:${target.paperRunId}`;
  const read = useReadResource(({ signal }) => api.getCash({ accountId: target.accountId, paperRunId: target.paperRunId, signal }), { enabled: target !== null, key, context: authContext, getContext: authContextNow });
  if (target === null) return { status: 'idle', cash: null, refresh: read.refresh };
  if (read.error && !read.hasLoaded) return { status: 'error', cash: null, refresh: read.refresh };
  if (!read.hasLoaded) return { status: 'loading', cash: null, refresh: read.refresh };
  return { status: 'ready', cash: read.data, refresh: read.refresh };
}
