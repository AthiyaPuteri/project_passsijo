/**
 * The context an order attempt belongs to (Batch 14c; SUB-11). A pure function: the caller reads the stores and passes the VALUES.
 *
 * The key is `authGeneration:accountId:runId`. It deliberately does NOT contain the workspace generation that `requestContextOf` (hooks/requestContext.js) adds for READS: that generation goes up on every account change,
 * so with it the way back from account B to account A would be a different context and the unresolved attempt of A would no longer be reachable, while its order may exist. What identifies an attempt is the SESSION
 * (the authentication generation: a new generation drops every attempt) and the EXACT account and run it was sent for (equality of ids, never a loose match, and never an account taken from the payload alone: the request must match this context).
 * Account and run must both be known, or there is no context to submit in.
 *
 * `userId` is not part of the key (a session has one user); it says whose unresolved order may be restored after a reload (SUB-04). Null when not known: nothing is restored then.
 *
 * @param {{ authGeneration: number, accountId: number | null, runId: number | null, userId?: number | null }} input
 * @returns {{ key: string, authGeneration: number, accountId: number | null, runId: number | null, userId: number | null }}
 */
export function submissionContextOf({ authGeneration, accountId, runId, userId = null }) {
  if (!Number.isInteger(authGeneration) || authGeneration < 0) throw new TypeError('The authentication generation must be a whole number.');
  const known = (id) => (Number.isSafeInteger(id) && id > 0 ? id : null);
  const account = known(accountId);
  const run = known(runId);
  return { key: `${authGeneration}:${account ?? '-'}:${run ?? '-'}`, authGeneration, accountId: account, runId: run, userId: known(userId) };
}
