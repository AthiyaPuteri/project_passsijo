import { AppError, ERROR_CODES } from './appError.js';
import { isIdempotencyKey } from '../utils/idempotencyKey.js';
import { isTransferRequest, normalizeTransfer, normalizeTransferPage, transferBodyOf, transferPathOf } from '../utils/transferContract.js';

/**
 * Virtual funds (utils/transferContract.js). Three services, each on the transport it may use:
 *  - createTransferReadApi(readTransport): GET the transfers of a run (one page, newest first);
 *  - createTransferWriteApi(transport): POST one top-up or withdrawal, with the Idempotency-Key of THIS intent (it never makes one), as bearer, never replayed;
 *  - createTransferRecoveryApi(readTransport): GET what became of a transfer whose answer was lost, by its key.
 *
 * A success that cannot be read is reported as an outcome that is not certain: the money may have moved. Nothing here retries.
 */
export function createTransferReadApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createTransferReadApi needs a read transport.');
  return Object.freeze({
    async listTransfers({ accountId, paperRunId, page = 1, pageSize = 10, signal } = {}) {
      const { data } = await transport.get(transferPathOf(accountId), { signal, query: { paperRunId, page, pageSize } });
      let answer;
      try {
        answer = normalizeTransferPage(data);
      } catch (cause) {
        throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
      }
      if (answer.paperRunId !== paperRunId) throw new AppError('The answer is about another run.', { code: ERROR_CODES.INVALID_RESPONSE });
      return answer;
    },
  });
}

/**
 * What became of a transfer whose answer was lost: GET /requests/{idempotencyKey}?operation=TOP_UP|WITHDRAW. It sends nothing and makes no key. Like services/orderRecoveryApi.js: a receipt that is not exactly about this
 * request is INVALID_RESPONSE, and a 404 (REQUEST_NOT_FOUND) is not a result: the request may never have arrived, or may still be running.
 */
export function createTransferRecoveryApi(reads) {
  if (!reads || typeof reads.get !== 'function') throw new TypeError('createTransferRecoveryApi needs a read transport.');
  const unreadable = (message, cause) => new AppError(message, { status: 200, code: ERROR_CODES.INVALID_RESPONSE, cause });

  return Object.freeze({
    /**
     * @param {{ key: string, request: object, generation?: number, signal?: AbortSignal }} input
     * @returns {Promise<{ outcome: 'COMPLETED', transfer: object } | { outcome: 'REJECTED', httpStatus: number, code: string }>}
     */
    async getReceipt({ key, request, generation, signal } = {}) {
      if (!isTransferRequest(request)) throw new AppError('The transfer request is not valid.', { code: ERROR_CODES.INVALID_REQUEST });
      if (!isIdempotencyKey(key)) throw new AppError('The Idempotency-Key is not a UUID.', { code: ERROR_CODES.INVALID_REQUEST });
      const options = { query: { operation: request.direction }, signal };
      if (generation !== undefined) options.generation = generation;
      const { data } = await reads.get(`/requests/${encodeURIComponent(key)}`, options);
      if (data?.operation !== request.direction || String(data.idempotencyKey).toLowerCase() !== key.toLowerCase()) throw unreadable('The receipt is about another request.');
      if (data.outcome === 'COMPLETED' && data.httpStatus === 201) {
        let transfer;
        try {
          transfer = normalizeTransfer(data.response);
        } catch (cause) {
          throw unreadable('The transfer in the receipt could not be read.', cause);
        }
        if (transfer.direction !== request.direction || transfer.amount !== request.amount) throw unreadable('The receipt is about a different transfer than the one sent.');
        if (data.resourceKey != null && data.resourceKey !== String(transfer.transferId)) throw unreadable('The receipt points to another transfer than its answer.');
        return { outcome: 'COMPLETED', transfer };
      }
      const code = data.response?.error?.code;
      if (data.outcome !== 'REJECTED' || ![409, 422].includes(data.httpStatus) || typeof code !== 'string' || code === '') throw unreadable('The receipt has an outcome that the contract does not list.');
      return { outcome: 'REJECTED', httpStatus: data.httpStatus, code };
    },
  });
}

export function createTransferWriteApi(transport) {
  if (!transport || typeof transport.post !== 'function') throw new TypeError('createTransferWriteApi needs a transport with post.');
  const unreadable = (message, cause, status = null) => new AppError(message, { status, code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true, cause });

  return Object.freeze({
    /**
     * @param {{ request: object, idempotencyKey: string, generation?: number, signal?: AbortSignal }} input
     * @returns {Promise<{ transfer: object, replayed: boolean }>}
     */
    async createTransfer({ request, idempotencyKey, generation, signal } = {}) {
      if (!isTransferRequest(request)) throw new AppError('The transfer request is not valid.', { code: ERROR_CODES.INVALID_REQUEST });
      if (!isIdempotencyKey(idempotencyKey)) throw new AppError('The Idempotency-Key is not a UUID.', { code: ERROR_CODES.INVALID_REQUEST });
      const options = { auth: 'bearer', replay: 'never', headers: { 'Idempotency-Key': idempotencyKey } };
      if (generation !== undefined) options.generation = generation;
      if (signal !== undefined) options.signal = signal;

      const answer = await transport.post(transferPathOf(request.accountId), transferBodyOf(request), options);
      if (answer.status !== 201) throw unreadable('The server answered a success that is not 201.', undefined, answer.status);
      let transfer;
      try {
        transfer = normalizeTransfer(answer.data);
      } catch (cause) {
        throw unreadable('The answer to the transfer could not be read.', cause, answer.status);
      }
      if (transfer.direction !== request.direction || transfer.amount !== request.amount) throw unreadable('The answer is about a different transfer than the one asked.', undefined, answer.status);
      return { transfer, replayed: answer.headers?.get?.('Idempotency-Replayed') === 'true' };
    },
  });
}
