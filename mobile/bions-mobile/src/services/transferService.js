/** Dana virtual (GET/POST /accounts/{id}/transfers, backend/docs/openapi.yaml 0.12.0). Uang selalu string. */
import { request } from './apiClient';
import { requireList } from './requireReply';

/**
 * @typedef {'TOP_UP'|'WITHDRAW'} TransferDirection
 * @typedef {{ accountId: number, paperRunId: number, direction: TransferDirection, amount: string }} TransferRequest
 * @typedef {{ transferId: number, direction: TransferDirection, amount: string,
 *   status: 'REQUESTED'|'COMPLETED'|'FAILED', simulatedBankLabel?: string, failureCode: string|null,
 *   failureMessage: string|null, completedAt: string|null, failedAt: string|null, createdAt: string }} Transfer
 */

/**
 * Transfer terbaru di run aktif (terbaru dulu). Yang ditolak server juga tercatat (status FAILED).
 *
 * @param {{ accountId: number, page?: number, pageSize?: number }} query
 * @param {AbortSignal} [signal]
 * @returns {Promise<Transfer[]>}
 */
export async function listTransfers({ accountId, page = 1, pageSize = 5 }, signal) {
  const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  return requireList(await request(`/accounts/${accountId}/transfers?${query.toString()}`, { signal })).data;
}

/**
 * Tambah atau tarik uang virtual. Langsung selesai di server (201 COMPLETED) atau ditolak (409).
 * Dipanggil hanya lewat services/transferSubmission (satu Idempotency-Key per niat).
 *
 * @param {TransferRequest} transfer
 * @param {string} idempotencyKey
 * @param {AbortSignal} [signal]
 * @returns {Promise<Transfer & { accountId: number, paperRunId: number }>}
 */
export function createTransfer({ accountId, paperRunId, direction, amount }, idempotencyKey, signal) {
  return request(`/accounts/${accountId}/transfers`, {
    method: 'POST',
    body: { paperRunId, direction, amount },
    headers: { 'Idempotency-Key': idempotencyKey },
    signal,
  });
}
