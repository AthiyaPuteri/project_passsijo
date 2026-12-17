import { AppError, ERROR_CODES } from './appError.js';
import { isIdempotencyKey } from '../utils/idempotencyKey.js';
import { accountPathOf, isNewRunRequest, normalizeAccountRunsView, normalizeNewRun } from '../utils/newRunContract.js';

/**
 * The READ service that checks what became of a new-run request whose outcome is uncertain (Batch 15c). Two reads, nothing else; it has no `post`, makes no key and sends no request that changes anything (the architecture test proves it).
 *
 *   getReceipt   GET /requests/{idempotencyKey}?operation=RESET_RUN   (OpenAPI: `operation` required and `RESET_RUN` is in its enum; 200 = the stored outcome of THIS user's request with that key; 404 REQUEST_NOT_FOUND = no finished result yet)
 *   getRuns      GET /accounts/{accountId}                            (the account with all its runs, read through utils/newRunContract.js normalizeAccountRunsView; the answer must be about the account asked for)
 *
 * What a receipt must be to be believed (anything else is INVALID_RESPONSE, which the model treats as uncertain, never as a result):
 *  - `operation` is RESET_RUN and `idempotencyKey` is the key that was asked for;
 *  - `outcome` COMPLETED: `httpStatus` 201 and `response` a new run (normalizeNewRun) for EXACTLY the request: the same account and `previousPaperRunId` equal to the run the user meant to replace. `resourceKey`, when given, is the new run's id as text.
 *    The shape of `response` is NOT in the OpenAPI (an untyped object; findings RUN-10 / SUB-18), so it is validated strictly here;
 *  - `outcome` REJECTED: `httpStatus` 409 or 422 (the stored business refusals) and `response.error.code` a text. The refusal's message and details are dropped (the details of RUN_RESET_BLOCKED are not readable anyway: RUN-11).
 * A 404 is NOT a result: it can mean the request never arrived, or it is still being made, or the receipt belongs to someone else. The retention of receipts is not stated by the contract (SUB-02).
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} reads a read transport
 */
export function createRunCreationRecoveryApi(reads) {
  if (!reads || typeof reads.get !== 'function') throw new TypeError('createRunCreationRecoveryApi needs a read transport.');

  const unreadable = (message, cause) => new AppError(message, { status: 200, code: ERROR_CODES.INVALID_RESPONSE, cause });
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

  /** The same transport, with the authentication generation of the attempt: a read of another generation is not sent. */
  const pinned = (generation) => (generation === undefined ? reads : { get: (path, options = {}) => reads.get(path, { ...options, generation }) });

  function readReceipt(data, key, request) {
    if (!isObject(data)) throw unreadable('The receipt is not an object.');
    if (data.operation !== 'RESET_RUN') throw unreadable('The receipt is for another operation.');
    if (typeof data.idempotencyKey !== 'string' || data.idempotencyKey.toLowerCase() !== key) throw unreadable('The receipt is for another key.');
    if (data.outcome === 'COMPLETED') {
      if (data.httpStatus !== 201) throw unreadable('A completed receipt must carry the 201.');
      let run;
      try {
        run = normalizeNewRun(data.response);
      } catch (cause) {
        throw unreadable('The run in the receipt could not be read.', cause);
      }
      if (run.accountId !== request.accountId || run.previousPaperRunId !== request.currentPaperRunId) throw unreadable('The receipt is about a different request than the one sent.');
      const { resourceKey } = data;
      if (resourceKey !== null && resourceKey !== undefined && resourceKey !== String(run.paperRunId)) throw unreadable('The receipt points to another run than its answer.');
      return { outcome: 'COMPLETED', run };
    }
    if (data.outcome === 'REJECTED') {
      const code = data.response?.error?.code;
      if (![409, 422].includes(data.httpStatus) || typeof code !== 'string' || code === '') throw unreadable('A rejected receipt must carry a stored refusal.');
      return { outcome: 'REJECTED', httpStatus: data.httpStatus, code };
    }
    throw unreadable('The receipt has an outcome the contract does not list.');
  }

  return Object.freeze({
    /**
     * @param {object} input
     * @param {string} input.key the Idempotency-Key of the intent (this function never makes one)
     * @param {object} input.request the new-run request that was sent with it
     * @param {number} [input.generation] the authentication generation of the attempt
     * @param {AbortSignal} [input.signal]
     * @returns {Promise<{ outcome: 'COMPLETED', run: object } | { outcome: 'REJECTED', httpStatus: number, code: string }>}
     */
    async getReceipt({ key, request, generation, signal } = {}) {
      if (!isIdempotencyKey(key)) throw new AppError('The Idempotency-Key is not a UUID.', { code: ERROR_CODES.INVALID_REQUEST });
      if (!isNewRunRequest(request)) throw new AppError('The new-run request is not valid.', { code: ERROR_CODES.INVALID_REQUEST });
      const { data } = await pinned(generation).get(`/requests/${encodeURIComponent(key)}`, { query: { operation: 'RESET_RUN' }, signal });
      return readReceipt(data, key, request);
    },

    /**
     * The account with all its runs as they are now. An answer that is not readable, or that is about another account, is INVALID_RESPONSE; a missing account is the transport's 404.
     * @returns {Promise<{ accountId: number, runs: { paperRunId: number, status: string }[] }>}
     */
    async getRuns({ request, generation, signal } = {}) {
      if (!isNewRunRequest(request)) throw new AppError('The new-run request is not valid.', { code: ERROR_CODES.INVALID_REQUEST });
      const { data } = await pinned(generation).get(accountPathOf(request.accountId), { signal });
      let account;
      try {
        account = normalizeAccountRunsView(data);
      } catch (cause) {
        throw unreadable('The runs of the account could not be read.', cause);
      }
      if (account.accountId !== request.accountId) throw unreadable('The answer is about another account.');
      return account;
    },
  });
}
