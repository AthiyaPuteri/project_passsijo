/**
 * The context a cancellation attempt belongs to (Batch 15b; the Batch 15a audit §10). A pure function: the caller reads the stores and passes the VALUES.
 *
 * The key is `authGeneration:accountId:runId:orderId`. Like the context of an order submission (features/ticket/submissionContext.js, SUB-11) it deliberately does NOT contain the workspace generation that `requestContextOf` (hooks/requestContext.js)
 * adds for READS: that generation goes up on every account change, so the way back from account B to account A would be a different context and the unresolved cancellation of A would no longer be reachable, while the order may be cancelled.
 * What identifies a cancellation is the SESSION (a new authentication generation drops every attempt), the EXACT account and run, and the order. Equality of ids, never a loose match.
 * Account, run and order must all be known, or there is no context to cancel in.
 *
 * It is a sibling of submissionContextOf and not an import of it: the ticket feature's architecture test keeps its files to the ticket's own consumers, and the order id is part of the key here.
 *
 * @param {{ authGeneration: number, accountId: number | null, runId: number | null, orderId: number | null }} input
 * @returns {{ key: string, authGeneration: number, accountId: number | null, runId: number | null, orderId: number | null }}
 */
export function cancellationContextOf({ authGeneration, accountId, runId, orderId }) {
  if (!Number.isInteger(authGeneration) || authGeneration < 0) throw new TypeError('The authentication generation must be a whole number.');
  const known = (id) => (Number.isSafeInteger(id) && id > 0 ? id : null);
  const account = known(accountId);
  const run = known(runId);
  const order = known(orderId);
  return { key: `${authGeneration}:${account ?? '-'}:${run ?? '-'}:${order ?? '-'}`, authGeneration, accountId: account, runId: run, orderId: order };
}
