import { useAuthStore } from '../stores/useAuthStore.js';
import { useWorkspaceStore } from '../stores/useWorkspaceStore.js';

/**
 * Hand the accounts of GET /accounts to the workspace store, which holds the CHOICE of account and run (never business data) -- but only while the session that read them is
 * still THE session (Batch 10d).
 *
 * Why: a screen applies the answer from an effect, which runs after the render that saw the data. If the session ends in between, the workspace store has already been emptied
 * by the sign-out; applying the answer then would put the old session's account back into a signed-out store (found as a rare failure of a logout-while-reading test).
 * So the answer is applied only when the auth store is authenticated AND its generation is still the one the read was started under.
 *
 * @param {object[]} accounts the normalized accounts
 * @param {string} authContext `auth:<generation>` of the render that saw them (what useReadResource was keyed with)
 * @returns {boolean} true when it was applied
 */
export function syncWorkspaceAccounts(accounts, authContext) {
  const auth = useAuthStore.getState();
  if (auth.status !== 'authenticated' || `auth:${auth.generation}` !== authContext) return false;
  const workspace = useWorkspaceStore.getState();
  workspace.setAccounts(accounts);
  if (workspace.accountId === null && accounts.length > 0) workspace.selectAccount(accounts[0].accountId);
  return true;
}
