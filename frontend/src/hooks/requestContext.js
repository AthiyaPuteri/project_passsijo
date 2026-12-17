import { useAuthStore } from '../stores/useAuthStore.js';
import { useWorkspaceStore } from '../stores/useWorkspaceStore.js';

/**
 * The "request context" of a read: who (auth generation) and where (workspace generation, account, run).
 * FE guide §7.2: "Apply a response only if user, session generation, account and run still match the request context."
 *
 * The context is one string, so it is cheap to compare and to use as an effect key.
 * `readRequestContext()` reads the stores NOW (use it when a response arrives); `useRequestContext()` is the same
 * value as a React hook (use it to restart a read when the context changes).
 */
export const requestContextOf = (auth, workspace) => `${auth.generation}:${workspace.generation}:${workspace.accountId ?? '-'}:${workspace.runId ?? '-'}`;

export const readRequestContext = () => requestContextOf(useAuthStore.getState(), useWorkspaceStore.getState());

export function useRequestContext() {
  const authGeneration = useAuthStore((state) => state.generation);
  const generation = useWorkspaceStore((state) => state.generation);
  const accountId = useWorkspaceStore((state) => state.accountId);
  const runId = useWorkspaceStore((state) => state.runId);
  return requestContextOf({ generation: authGeneration }, { generation, accountId, runId });
}
