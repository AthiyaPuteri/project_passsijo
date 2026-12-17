import { useEffect } from 'react';
import { syncWorkspaceAccounts } from '../../hooks/syncWorkspaceAccounts.js';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getDashboardApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore.js';

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/**
 * The account and run the market screens read private data for (Batch 10b). Direct entry to /app/market/{id} comes before the Beranda ever ran, so the
 * accounts are read here (GET /accounts, the same read the Beranda does) and handed to the workspace store, which holds the choice (never business data) and forgets
 * it when the session changes. Pasar shows the account in its hero; Detail saham reads the position of THIS account and run.
 *
 * @returns {{ accountsStatus: 'loading' | 'ready' | 'error', account: object | null, run: object | null, accountId: number | null, runId: number | null, ready: boolean }}
 */
export function useWorkspaceAccount() {
  const api = getDashboardApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const accounts = useReadResource(({ signal }) => api.listAccounts({ signal }), { key: 'market:accounts', context: authContext, getContext: authContextNow });
  const accountId = useWorkspaceStore((state) => state.accountId);
  const runId = useWorkspaceStore((state) => state.runId);
  const run = useWorkspaceStore((state) => state.runs.find((item) => item.paperRunId === state.runId) ?? null);

  useEffect(() => {
    if (accounts.data) syncWorkspaceAccounts(accounts.data, authContext); // only while this session is still the session (a late answer never refills a signed-out store)
  }, [accounts.data, authContext]);

  const account = accounts.data?.find((item) => item.accountId === accountId) ?? null;
  const accountsStatus = accounts.hasLoaded ? 'ready' : accounts.error ? 'error' : 'loading';
  return { accountsStatus, account, run, accountId, runId, ready: accountId !== null && runId !== null, retryAccounts: accounts.refresh };
}
