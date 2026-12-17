import { AppError, ERROR_CODES } from './appError.js';
import { isIdempotencyKey } from '../utils/idempotencyKey.js';
import { isNewRunRequest, newRunBodyOf, newRunPathOf, normalizeNewRun } from '../utils/newRunContract.js';

/**
 * The write service of POST /accounts/{accountId}/runs (Batch 15c; OpenAPI `POST /api/v1/accounts/{accountId}/runs`, parameter Idempotency-Key, body `{ currentPaperRunId }`, answer 201 = the new run). ONE function, built on a transport the CALLER gives it.
 *
 * It is deliberately NOT wired to the app: no getter, no import of authServices.js or readTransport.js, and nothing in the application imports this file (src/features/runCreation/runCreation.architecture.test.js proves it). A later batch connects it, behind the
 * write-transport decision (SUB-14), not this one.
 *
 * Rules it keeps:
 * - the request must be a new-run request and the key a UUID, else nothing is sent (INVALID_REQUEST). The key is NEVER made here (the caller makes one per confirmed intent);
 * - the key goes in the `Idempotency-Key` header, the body is `{ currentPaperRunId }` and nothing else, `Authorization: Bearer` through the transport (`auth: 'bearer'`);
 * - `replay: 'never'` and no loop: the auth transport already never refreshes or replays a POST, and this service never sends twice;
 * - the answer must be a 201 whose identities are the ones asked for: the same account and `previousPaperRunId` equal to the run the user meant to replace, and a new run id that is a different run. Anything else that came back as a success (another status,
 *   an unreadable body, another account, another previous run) is an outcome the screen can not establish, so it is an AppError INVALID_RESPONSE with `outcomeUncertain: true`: the server may have created a run.
 *
 * The 201 means "a new run exists and the old one is archived" and nothing more. The answer's own figures (`startedAt`, `rulesVersion`, `startingCash`) are reported when the server gave them and are null otherwise; this service makes none.
 *
 * @param {{ post: (path: string, body: unknown, options: object) => Promise<{ data: unknown, status: number, headers: Headers, requestId: string | null }> }} transport an auth transport (createAuthTransport)
 */
export function createRunCreationApi(transport) {
  if (!transport || typeof transport.post !== 'function') throw new TypeError('createRunCreationApi needs a transport with post.');

  const unreadable = (message, cause, status = null) => new AppError(message, { status, code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true, cause });

  return Object.freeze({
    /**
     * @param {object} input
     * @param {object} input.request a new-run request (utils/newRunContract.js)
     * @param {string} input.idempotencyKey the key of THIS intent (this function never makes one)
     * @param {number} [input.generation] the authentication generation the attempt belongs to: the transport sends nothing when it is no longer the current one
     * @param {AbortSignal} [input.signal]
     * @returns {Promise<{ run: object, replayed: boolean, requestId: string | null }>} `replayed` is true when the server answered with its stored first answer (`Idempotency-Replayed: true`)
     */
    async createRun({ request, idempotencyKey, generation, signal } = {}) {
      if (!isNewRunRequest(request)) throw new AppError('The new-run request is not valid.', { code: ERROR_CODES.INVALID_REQUEST });
      if (!isIdempotencyKey(idempotencyKey)) throw new AppError('The Idempotency-Key is not a UUID.', { code: ERROR_CODES.INVALID_REQUEST });
      const options = { auth: 'bearer', replay: 'never', headers: { 'Idempotency-Key': idempotencyKey } };
      if (generation !== undefined) options.generation = generation;
      if (signal !== undefined) options.signal = signal;

      const answer = await transport.post(newRunPathOf(request.accountId), newRunBodyOf(request), options);

      if (answer.status !== 201) throw unreadable('The server answered a success that is not 201.', undefined, answer.status);
      let run;
      try {
        run = normalizeNewRun(answer.data);
      } catch (cause) {
        throw unreadable('The answer to the new run could not be read.', cause, answer.status);
      }
      if (run.accountId !== request.accountId) throw unreadable('The answer is about a different account than the one asked.', undefined, answer.status);
      if (run.previousPaperRunId !== request.currentPaperRunId) throw unreadable('The answer replaces a different run than the one asked.', undefined, answer.status);
      return { run, replayed: answer.headers?.get?.('Idempotency-Replayed') === 'true', requestId: answer.requestId ?? null };
    },
  });
}
