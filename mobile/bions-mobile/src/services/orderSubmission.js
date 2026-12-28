/**
 * Prosedur kirim order (guide §12.1, §12.3). Mutasi ini fungsi biasa, bukan hook baca;
 * layar memanggilnya dari handler dan mengatur `isSubmitting` sendiri.
 *
 * Aturan key:
 * - Satu key per niat. Key disimpan sebelum request dikirim.
 * - Hasil belum pasti (timeout, jaringan putus, 5xx selain 503, 503 OUTCOME_UNCONFIRMED, atau jawaban sukses
 *   yang isinya tidak lengkap): key dan niat dipertahankan, lalu hasilnya dicek lewat GET /requests/{key}.
 *   Kirim ulang niat yang sama memakai key yang sama.
 * - Kiriman PERTAMA yang dijawab pasti melepas key: diterima dengan data order, ditolak, atau tidak diproses
 *   (401, 403, 429, 503 lain, offline). Percobaan berikutnya niat baru, jadi order lain tidak tertahan.
 * - KIRIM ULANG (niatnya masih tersimpan, juga dari app yang tertutup): 401, 403, 429, 503, dan offline hanya berkata
 *   tentang kiriman ulang itu. Kiriman sebelumnya mungkin sudah jadi, jadi key dipertahankan sampai server menjawab
 *   niatnya sendiri, atau pengguna melepasnya (letGoOrder).
 */
import * as Crypto from 'expo-crypto';
import { ApiError } from './apiClient';
import { getRequestOutcome, placeOrder } from './orderService';
import { clearPendingOrder, loadPendingOrder, savePendingOrder } from './pendingOrderStorage';
import { requireReply } from './requireReply';

const ORDER_FIELDS = ['accountId', 'paperRunId', 'instrumentId', 'side', 'orderType', 'quantity', 'limitPrice', 'timeInForce'];
const UNCERTAIN_CODES = [
  'TIMEOUT',
  'NETWORK_ERROR',
  'INVALID_RESPONSE',
  'REQUEST_IN_PROGRESS',
  'OUTCOME_UNCONFIRMED',
];
const RETRYABLE_STATUSES = [403, 429, 503];
/** Server mencari key itu dulu sebelum menjawab dengan status ini, jadi jawabannya berlaku juga untuk kiriman sebelumnya. */
const INTENT_STATUSES = [400, 404, 409, 422];
/** Kecuali kode ini: jawaban tanpa kode bukan dari server BIONS, dan key yang sudah dipakai berarti kiriman pertama tercatat. */
const NOT_ABOUT_INTENT = ['UNKNOWN_ERROR', 'IDEMPOTENCY_KEY_REUSED'];

/** Dua body order sama persis (niat yang sama). */
export function sameIntent(a, b) {
  return Boolean(a && b) && ORDER_FIELDS.every((field) => a[field] === b[field]);
}

/**
 * Golongkan error dari POST /orders.
 * @param {any} error
 * @returns {'uncertain'|'retryable'|'rejected'}
 */
export function classifySendError(error) {
  if (!(error instanceof ApiError)) return 'uncertain'; // mis. abort: request mungkin sudah sampai server
  if (UNCERTAIN_CODES.includes(error.code)) return 'uncertain';
  if (error.status === 503 && error.code === 'UNKNOWN_ERROR') return 'uncertain'; // dari perantara, bukan server BIONS
  if (['SESSION_REFRESHED', 'OFFLINE_NOT_SENT'].includes(error.code) || RETRYABLE_STATUSES.includes(error.status)) return 'retryable';
  if (error.status >= 500 || error.status === 0) return 'uncertain';
  return 'rejected';
}

/**
 * Nasib niat setelah kirimannya gagal. Dipakai order dan transfer (lihat "Aturan key" di atas).
 *
 * @template {{ idempotencyKey: string, userId: number }} T
 * @param {object} input
 * @param {any} input.error
 * @param {T} input.pending
 * @param {boolean} input.isResend Niat ini sudah pernah dikirim dan hasilnya belum pasti.
 * @param {(pending: T) => Promise<void>} input.clear
 * @returns {Promise<{ kind: 'uncertain', pending: T, error: any } | { kind: 'retryable'|'rejected', error: ApiError }>}
 */
export async function settleFailedSend({ error, pending, isResend, clear }) {
  const kind = classifySendError(error);
  const isAnswered = INTENT_STATUSES.includes(error?.status) && !NOT_ABOUT_INTENT.includes(error.code);
  if (kind === 'uncertain' || (isResend && !isAnswered)) return { kind: 'uncertain', pending, error };
  await clear(pending);
  return { kind, error };
}

/** Jawaban sukses yang benar-benar berisi order (bukan body kosong atau terpotong). */
export function isOrderReply(value) {
  return Number.isInteger(value?.orderId) && typeof value.status === 'string';
}

/**
 * Baca jawaban tersimpan GET /requests/{key}. Hanya COMPLETED dengan data lengkap dan REJECTED dengan kode
 * error yang dianggap pasti; selain itu null (belum pasti), bukan dianggap ditolak.
 *
 * @param {any} outcome
 * @param {(value: any) => boolean} isExpected Pemeriksaan isi untuk COMPLETED.
 * @returns {{ kind: 'accepted', response: any } | { kind: 'rejected', error: ApiError } | null}
 */
export function readStoredOutcome(outcome, isExpected) {
  if (outcome?.outcome === 'COMPLETED' && isExpected(outcome.response)) {
    return { kind: 'accepted', response: outcome.response };
  }
  const refusal = outcome?.response?.error;
  if (outcome?.outcome === 'REJECTED' && refusal?.code) {
    const { code, message, details } = refusal;
    return { kind: 'rejected', error: new ApiError({ status: outcome.httpStatus, code, message, details }) };
  }
  return null;
}

/**
 * Pastikan hasil niat yang tersimpan (GET /requests/{key}?operation=PLACE_ORDER).
 *
 * @param {import('./pendingOrderStorage').PendingOrder} pending
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ kind: 'accepted', order: any } | { kind: 'rejected', error: ApiError } | { kind: 'pending', error?: any }>}
 */
export async function confirmOutcome(pending, signal) {
  try {
    const outcome = await getRequestOutcome(pending.idempotencyKey, 'PLACE_ORDER', signal);
    const stored = readStoredOutcome(outcome, isOrderReply);
    if (!stored) return { kind: 'pending', error: new ApiError({ code: 'INVALID_RESPONSE' }) };
    await clearPendingOrder(pending);
    return stored.kind === 'accepted' ? { kind: 'accepted', order: stored.response } : stored;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'REQUEST_NOT_FOUND') return { kind: 'pending' };
    return { kind: 'pending', error };
  }
}

/**
 * Lepas niat yang hasilnya belum pasti atas keputusan pengguna, setelah ia melihat daftarnya sendiri (seperti "Lepaskan
 * catatan" di web). Server ditanya sekali lagi: niat dilepas hanya bila server menjawab belum punya hasilnya.
 *
 * @template {{ idempotencyKey: string, userId: number }} T
 * @param {T} pending
 * @param {(pending: T) => Promise<any>} confirm confirmOutcome atau confirmTransfer.
 * @param {(pending: T) => Promise<void>} clear
 * @returns {Promise<{ kind: 'released' } | any>} Selain 'released': jawaban `confirm`, dan niatnya tidak dilepas di sini.
 */
export async function letGo(pending, confirm, clear) {
  const outcome = await confirm(pending);
  if (outcome.kind !== 'pending' || outcome.error) return outcome;
  await clear(pending);
  return { kind: 'released' };
}

/** @param {import('./pendingOrderStorage').PendingOrder} pending */
export const letGoOrder = (pending) => letGo(pending, confirmOutcome, clearPendingOrder);

/**
 * Kirim satu niat order.
 *
 * @param {object} input
 * @param {import('./orderService').PlaceOrderRequest} input.order
 * @param {number} input.userId
 * @param {string} input.symbol
 * @param {string|null} input.name
 * @param {number} input.lotSize
 * @param {string|null} [input.idempotencyKey] Key niat yang dikirim ulang, supaya tetap sama walau catatannya sudah hilang.
 * @returns {Promise<
 *   | { kind: 'accepted', order: any }
 *   | { kind: 'rejected', error: ApiError }
 *   | { kind: 'retryable', error: ApiError }
 *   | { kind: 'uncertain', pending: import('./pendingOrderStorage').PendingOrder, error: any }
 *   | { kind: 'blocked', pending: import('./pendingOrderStorage').PendingOrder }>}
 *   `blocked`: masih ada niat lain yang hasilnya belum pasti; pastikan dulu, jangan kirim order baru.
 */
export async function submitOrder({ order, userId, symbol, name, lotSize, idempotencyKey = null }) {
  let pending = await loadPendingOrder(userId);

  if (pending && !sameIntent(pending.order, order)) {
    const earlier = await confirmOutcome(pending);
    if (earlier.kind === 'pending') return { kind: 'blocked', pending };
    pending = null;
  }

  const usedKey = pending?.idempotencyKey ?? idempotencyKey;
  const now = new Date().toISOString();
  pending = pending
    ? { ...pending, sentAt: now }
    : { idempotencyKey: usedKey ?? Crypto.randomUUID(), userId, order, symbol, name, lotSize, savedAt: now, sentAt: now };
  await savePendingOrder(pending);

  try {
    const placed = requireReply(await placeOrder(order, pending.idempotencyKey), isOrderReply);
    await clearPendingOrder(pending);
    return { kind: 'accepted', order: placed };
  } catch (error) {
    return settleFailedSend({ error, pending, isResend: usedKey != null, clear: clearPendingOrder });
  }
}
