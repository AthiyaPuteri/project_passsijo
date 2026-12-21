/**
 * Was a failed staff write REFUSED (the server said no with a status the contract documents: nothing was done) or is its outcome UNCERTAIN? The staff write transports mark every failure that is not a documented refusal as
 * `outcomeUncertain` (a timeout, a lost connection, a 5xx, a success that could not be read, a session that changed while it was on the wire). A failure that never left (`INVALID_REQUEST`, or a session that had already changed:
 * `REQUEST_ABORTED` without the mark) is 'not-sent'. Anything this function does not know is 'uncertain': it can not be said that nothing was done. Pure.
 * @returns {'rejected' | 'uncertain' | 'not-sent'}
 */
export function classifyStaffWriteFailure(error) {
  if (error?.outcomeUncertain === true) return 'uncertain';
  if (error?.code === 'INVALID_REQUEST' || error?.code === 'REQUEST_ABORTED') return 'not-sent';
  if (typeof error?.status === 'number') return 'rejected';
  return 'uncertain';
}
