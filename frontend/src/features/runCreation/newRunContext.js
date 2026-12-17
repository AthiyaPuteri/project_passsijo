/**
 * The context a "Mulai run baru" attempt belongs to (Batch 15c; the Batch 15a audit §10). A pure function: the caller reads the stores and passes the VALUES.
 *
 * The key is `authGeneration:accountId:runId`. Like the contexts of an order submission and of a cancellation (SUB-11) it deliberately does NOT contain the workspace generation that `requestContextOf` (hooks/requestContext.js) adds for READS: that generation goes up
 * on every account or run change, so the way back from account B to account A would be a different context and the unresolved attempt of A would no longer be reachable, while its run may have been started. What identifies an attempt is the SESSION (a new
 * authentication generation drops every attempt), the EXACT account and the run it means to replace. Equality of ids, never a loose match. Account and run must both be known, or there is no context to start a run in.
 *
 * It is a sibling of the other two contexts and not an import of them: their features keep their files to their own consumers.
 *
 * @param {{ authGeneration: number, accountId: number | null, runId: number | null }} input
 * @returns {{ key: string, authGeneration: number, accountId: number | null, runId: number | null }}
 */
export function newRunContextOf({ authGeneration, accountId, runId }) {
  if (!Number.isInteger(authGeneration) || authGeneration < 0) throw new TypeError('The authentication generation must be a whole number.');
  const known = (id) => (Number.isSafeInteger(id) && id > 0 ? id : null);
  const account = known(accountId);
  const run = known(runId);
  return { key: `${authGeneration}:${account ?? '-'}:${run ?? '-'}`, authGeneration, accountId: account, runId: run };
}
