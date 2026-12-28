/**
 * Prosedur batal sisa order (guide §12.1, §12.3, §13.2). Sama dengan kirim order:
 * - Satu Idempotency-Key per niat batal (order + versi yang dilihat pengguna), disimpan sebelum dikirim.
 * - Hasil belum pasti: key dipertahankan, hasilnya dicek lewat GET /requests/{key}?operation=CANCEL_ORDER.
 * - Tidak ada kirim ulang otomatis.
 *
 * Key disimpan di memori selama app berjalan. Batal tidak membuat order atau menahan dana baru,
 * jadi niat batal tidak perlu bertahan setelah app ditutup: layar memuat ulang status order dari server.
 */
import * as Crypto from 'expo-crypto';
import { cancelOrder, getRequestOutcome } from './orderService';
import { classifySendError, isOrderReply, readStoredOutcome } from './orderSubmission';
import { requireReply } from './requireReply';

/** @type {Map<string, string>} niat batal → Idempotency-Key */
const keys = new Map();

const intentKey = (orderId, version) => `${orderId}:${version ?? '-'}`;

/** Lepas key setelah server menjawab pasti. */
function release(orderId, version) {
  keys.delete(intentKey(orderId, version));
}

/**
 * Kirim batal untuk sisa order.
 *
 * @param {{ orderId: number, version: number|null }} order Order sesuai yang dilihat pengguna.
 * @returns {Promise<
 *   | { kind: 'accepted', order: any }
 *   | { kind: 'rejected', error: import('./apiClient').ApiError }
 *   | { kind: 'retryable', error: import('./apiClient').ApiError }
 *   | { kind: 'uncertain', idempotencyKey: string }>}
 */
export async function submitCancel({ orderId, version }) {
  const intent = intentKey(orderId, version);
  let key = keys.get(intent);
  if (!key) {
    key = Crypto.randomUUID();
    keys.set(intent, key);
  }

  try {
    const order = requireReply(await cancelOrder(orderId, version, key), isOrderReply);
    release(orderId, version);
    return { kind: 'accepted', order };
  } catch (error) {
    const kind = classifySendError(error);
    if (kind === 'uncertain') return { kind, idempotencyKey: key };
    if (kind === 'rejected') release(orderId, version);
    return { kind, error };
  }
}

/**
 * Pastikan hasil batal yang belum pasti.
 *
 * @param {{ orderId: number, version: number|null, idempotencyKey: string }} pending
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ kind: 'accepted', order: any } | { kind: 'rejected', error: import('./apiClient').ApiError } | { kind: 'pending' }>}
 */
export async function confirmCancel({ orderId, version, idempotencyKey }, signal) {
  try {
    const outcome = await getRequestOutcome(idempotencyKey, 'CANCEL_ORDER', signal);
    const stored = readStoredOutcome(outcome, isOrderReply);
    if (!stored) return { kind: 'pending' };
    release(orderId, version);
    return stored.kind === 'accepted' ? { kind: 'accepted', order: stored.response } : stored;
  } catch {
    return { kind: 'pending' }; // termasuk 404 REQUEST_NOT_FOUND: server belum punya hasil
  }
}
