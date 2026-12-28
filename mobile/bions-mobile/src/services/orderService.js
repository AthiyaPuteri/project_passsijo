/** Endpoint order sesuai backend/docs/openapi.yaml di repo utama (wolfdroid/project_passsijo, main). */
import { request } from './apiClient';
import { requireList, requireReply } from './requireReply';

/**
 * @typedef {{ orderId: number, symbol: string, side: 'BUY'|'SELL', quantity: number, limitPrice: string,
 *   status: string, filledQuantity: number, submittedAt: string }} OrderSummary
 */

/**
 * Daftar order satu run, terbaru dulu (berpaginasi). Saringan dikerjakan server, jadi `total` adalah jumlah
 * order di saringan itu dan `counts` jumlah per saringan untuk seluruh run, bukan hanya halaman ini.
 *
 * @param {{ accountId: number, paperRunId?: number, group?: 'OPEN'|'FINISHED'|null, page?: number, pageSize?: number }} params
 *   group OPEN = semua yang belum selesai (termasuk UNKNOWN); tanpa group = semua order.
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ data: OrderSummary[], total: number, page: number, pageSize: number,
 *   counts: { all: number, open: number, finished: number }|null }>}
 */
export async function listOrders({ accountId, paperRunId, group = null, page = 1, pageSize = 20 }, signal) {
  const query = new URLSearchParams({ accountId: String(accountId), page: String(page), pageSize: String(pageSize) });
  if (paperRunId != null) query.set('paperRunId', String(paperRunId));
  if (group) query.set('group', group);
  const body = requireList(await request(`/orders?${query.toString()}`, { signal }));
  return {
    data: body.data,
    total: body.total ?? 0,
    page: body.page ?? page,
    pageSize: body.pageSize ?? pageSize,
    counts: body.counts ?? null,
  };
}

/**
 * @typedef {{ fillId: number, quantity: number, price: string, executedAt: string, value?: string,
 *   fees?: string, charges?: Array<{ code: string, amount: string }>,
 *   settlement?: { status: 'PENDING'|'SETTLED'|'FAILED', dueAt: string, settledAt: string|null }|null }} OrderFill
 * @typedef {OrderSummary & { instrumentId: number, version: number, sessionDate: string, expiresAt: string,
 *   queuedAt: string|null, cancelRequestedAt: string|null, terminalReasonCode: string|null,
 *   fillSummary?: { filledQuantity: number, averagePrice: string|null, filledValue: string, fees: string, netAmount: string },
 *   reservation: { status: 'ACTIVE'|'RELEASED', reservedCash: string, reservedQuantity: number }|null,
 *   fills: OrderFill[], events: Array<{ sequenceNo: number, eventType: string, occurredAt: string, reasonCode: string|null }> }} OrderDetail
 */

/**
 * Satu order dengan riwayat, dana ditahan, dan isian (GET /orders/{orderId}).
 * 404 ORDER_NOT_FOUND juga untuk order milik pengguna lain.
 *
 * @param {number} orderId
 * @param {AbortSignal} [signal]
 * @returns {Promise<OrderDetail>}
 */
export function getOrder(orderId, signal) {
  return request(`/orders/${orderId}`, { signal });
}

/**
 * Batalkan sisa order yang masih terbuka (POST /orders/{orderId}/cancel). Selalu dengan Idempotency-Key
 * milik niat batal ini; `expectedVersion` menolak bila order sudah berubah (409 VERSION_CONFLICT).
 * Tidak pernah diulang otomatis (lihat services/orderCancel.js).
 *
 * @param {number} orderId
 * @param {number|null} expectedVersion
 * @param {string} idempotencyKey
 * @param {AbortSignal} [signal]
 * @returns {Promise<OrderSummary>}
 */
export function cancelOrder(orderId, expectedVersion, idempotencyKey, signal) {
  const body = expectedVersion == null ? {} : { expectedVersion };
  return request(`/orders/${orderId}/cancel`, {
    method: 'POST',
    body,
    headers: { 'Idempotency-Key': idempotencyKey },
    signal,
  });
}

/**
 * @typedef {{ accountId: number, paperRunId: number, instrumentId: number, side: 'BUY'|'SELL',
 *   orderType: 'LIMIT', quantity: number, limitPrice: string, timeInForce: 'DAY' }} PlaceOrderRequest
 * @typedef {{ accountId: number, paperRunId: number, instrumentId: number, symbol: string, side: 'BUY'|'SELL',
 *   orderType: 'LIMIT', quantity: number, limitPrice: string, timeInForce: 'DAY',
 *   grossValue: string, estimatedFees: string, estimatedTotal: string, lotSize: number, priceStep: string,
 *   referencePrice: string, lowerLimit: string, upperLimit: string, firstStatus: 'PENDING_ACK'|'QUEUED',
 *   sessionDate: string, expiresAt: string, asOf: string }} OrderEstimate
 *   estimatedFees: total biaya (satu angka). estimatedTotal: BELI = dana yang akan ditahan (nilai + biaya),
 *   JUAL = dana bersih (nilai - biaya).
 */

/**
 * Cek dan estimasi order tanpa membuatnya (GET /orders/estimate, sama dengan web). Pemeriksaannya sama
 * dengan POST /orders dan tidak menahan apa pun, jadi tanpa Idempotency-Key. Order yang tidak bisa dikirim
 * dijawab dengan error: 400 (isian, `details[].issue`), 404, atau 409 (mis. INSUFFICIENT_BUYING_POWER).
 *
 * @param {PlaceOrderRequest} order
 * @param {AbortSignal} [signal]
 * @returns {Promise<OrderEstimate>}
 */
export function estimateOrder(order, signal) {
  const query = new URLSearchParams({
    accountId: String(order.accountId),
    paperRunId: String(order.paperRunId),
    instrumentId: String(order.instrumentId),
    side: order.side,
    quantity: String(order.quantity),
    limitPrice: order.limitPrice,
  });
  return request(`/orders/estimate?${query.toString()}`, { signal });
}

/**
 * Kirim order (POST /orders). Selalu dengan Idempotency-Key milik niat ini (guide §12.1).
 * Tidak pernah diulang otomatis; pemanggil yang memutuskan (lihat services/orderSubmission.js).
 *
 * @param {PlaceOrderRequest} order
 * @param {string} idempotencyKey
 * @param {AbortSignal} [signal]
 * @returns {Promise<OrderSummary & { reservedCash?: string, createdAt?: string, expiresAt?: string, sessionDate?: string, version?: number }>}
 */
export function placeOrder(order, idempotencyKey, signal) {
  return request('/orders', { method: 'POST', body: order, headers: { 'Idempotency-Key': idempotencyKey }, signal });
}

/**
 * Hasil permintaan sebelumnya (GET /requests/{key}). 404 REQUEST_NOT_FOUND berarti belum ada hasil. Jawaban untuk key atau
 * operasi lain dianggap tidak terbaca (INVALID_RESPONSE), bukan hasil permintaan ini.
 *
 * @param {string} idempotencyKey
 * @param {'PLACE_ORDER'|'CANCEL_ORDER'|'TOP_UP'|'WITHDRAW'} operation
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ operation: string, idempotencyKey: string, outcome: 'COMPLETED'|'REJECTED', httpStatus: number, response: any,
 *   completedAt: string }>}
 */
export async function getRequestOutcome(idempotencyKey, operation, signal) {
  const query = new URLSearchParams({ operation });
  const receipt = await request(`/requests/${encodeURIComponent(idempotencyKey)}?${query.toString()}`, { signal });
  return requireReply(
    receipt,
    (value) => value?.operation === operation && value.idempotencyKey?.toLowerCase() === idempotencyKey.toLowerCase(),
  );
}
