/**
 * Prosedur kirim tambah/tarik dana virtual. Aturannya sama dengan order (services/orderSubmission, guide §12.1):
 * satu key per niat, disimpan SEBELUM request dikirim; hasil belum pasti dicek lewat
 * GET /requests/{key}?operation=TOP_UP|WITHDRAW, bukan dikirim ulang sebagai niat baru; tanpa retry otomatis.
 * Kapan key dilepas atau dipertahankan: settleFailedSend.
 */
import * as Crypto from 'expo-crypto';
import { ApiError } from './apiClient';
import { getRequestOutcome } from './orderService';
import { letGo, readStoredOutcome, settleFailedSend } from './orderSubmission';
import { createPendingStorage } from './pendingIntentStorage';
import { requireReply } from './requireReply';
import { createTransfer } from './transferService';

/** Terpisah dari niat order: keduanya boleh terbuka bersamaan. */
const storage = createPendingStorage({
  prefix: 'bions.pendingTransfer.v2',
  legacyKey: 'bions.pendingTransfer.v1',
  isValid: (value) => Boolean(value.transfer),
});
const TRANSFER_FIELDS = ['accountId', 'paperRunId', 'direction', 'amount'];

/**
 * @typedef {{ idempotencyKey: string, userId: number, transfer: import('./transferService').TransferRequest,
 *   savedAt: string, sentAt: string }} PendingTransfer
 */

/**
 * Niat transfer yang hasilnya belum pasti, milik pengguna ini saja.
 * @type {(userId: number|null|undefined) => Promise<PendingTransfer|null>}
 */
export const loadPendingTransfer = storage.load;

/** Jawaban sukses yang benar-benar berisi transfer. */
function isTransferReply(value) {
  return Number.isInteger(value?.transferId) && typeof value.status === 'string';
}

/** Dua permintaan transfer sama persis (niat yang sama). */
export function sameTransfer(a, b) {
  return Boolean(a && b) && TRANSFER_FIELDS.every((field) => a[field] === b[field]);
}

/**
 * Pastikan hasil niat yang tersimpan.
 *
 * @param {PendingTransfer} pending
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ kind: 'accepted', transfer: any } | { kind: 'rejected', error: ApiError } | { kind: 'pending', error?: any }>}
 */
export async function confirmTransfer(pending, signal) {
  try {
    const outcome = await getRequestOutcome(pending.idempotencyKey, pending.transfer.direction, signal);
    const stored = readStoredOutcome(outcome, isTransferReply);
    if (!stored) return { kind: 'pending', error: new ApiError({ code: 'INVALID_RESPONSE' }) };
    await storage.clear(pending);
    return stored.kind === 'accepted' ? { kind: 'accepted', transfer: stored.response } : stored;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'REQUEST_NOT_FOUND') return { kind: 'pending' };
    return { kind: 'pending', error };
  }
}

/** Lepas transfer yang belum pasti atas keputusan pengguna (lihat letGo). @param {PendingTransfer} pending */
export const letGoTransfer = (pending) => letGo(pending, confirmTransfer, storage.clear);

/**
 * Kirim satu niat transfer.
 *
 * @param {{ transfer: import('./transferService').TransferRequest, userId: number, idempotencyKey?: string|null }} input
 *   `idempotencyKey`: key niat yang dikirim ulang, supaya tetap sama walau catatannya sudah hilang.
 * @returns {Promise<
 *   | { kind: 'accepted', transfer: any }
 *   | { kind: 'rejected', error: ApiError }
 *   | { kind: 'retryable', error: ApiError }
 *   | { kind: 'uncertain', pending: PendingTransfer, error: any }
 *   | { kind: 'blocked', pending: PendingTransfer }>}
 *   `blocked`: transfer lain belum pasti; pastikan dulu, jangan kirim yang baru.
 */
export async function submitTransfer({ transfer, userId, idempotencyKey = null }) {
  let pending = await loadPendingTransfer(userId);

  if (pending && !sameTransfer(pending.transfer, transfer)) {
    const earlier = await confirmTransfer(pending);
    if (earlier.kind === 'pending') return { kind: 'blocked', pending };
    pending = null;
  }

  const usedKey = pending?.idempotencyKey ?? idempotencyKey;
  const now = new Date().toISOString();
  pending = pending
    ? { ...pending, sentAt: now }
    : { idempotencyKey: usedKey ?? Crypto.randomUUID(), userId, transfer, savedAt: now, sentAt: now };
  await storage.save(pending);

  try {
    const done = requireReply(await createTransfer(transfer, pending.idempotencyKey), isTransferReply);
    await storage.clear(pending);
    return { kind: 'accepted', transfer: done };
  } catch (error) {
    return settleFailedSend({ error, pending, isResend: usedKey != null, clear: storage.clear });
  }
}
