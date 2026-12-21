/**
 * What the Staff Console foundation reads (Batch 21b): the `attention` list of GET /staff/ops/status (backend/docs/openapi.yaml, Staff; read only). Only that list and the time of the answer are kept: the backlogs, the pool and the
 * other numbers of the answer belong to the Service status page (a later batch) and are not read here. Strict: an answer that is not this is refused as a whole.
 */
export const ATTENTION_CODES = Object.freeze(['OUTBOX_DEAD', 'OUTBOX_BACKLOG', 'OUTBOX_EXPIRED_CLAIMS', 'SETTLEMENT_OVERDUE', 'UNKNOWN_ORDERS', 'DATA_VIOLATIONS', 'POOL_FULL']);

/** What each code means for a person (the page of the status has the details). */
export const ATTENTION_WORDS = Object.freeze({
  OUTBOX_DEAD: 'ada pesan antrean kirim yang gagal permanen',
  OUTBOX_BACKLOG: 'antrean kirim tertunda',
  OUTBOX_EXPIRED_CLAIMS: 'ada pesan antrean kirim yang waktu prosesnya habis',
  SETTLEMENT_OVERDUE: 'ada penyelesaian yang terlambat',
  UNKNOWN_ORDERS: 'ada order yang hasilnya belum pasti',
  DATA_VIOLATIONS: 'pemeriksaan data menemukan pelanggaran',
  POOL_FULL: 'koneksi database penuh',
});

function fail(message) {
  throw new TypeError(`Invalid staff data: ${message}`);
}

/** @returns {{ asOf: string, attention: string[] }} */
export function normalizeOpsAttention(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) fail('the answer must be an object');
  if (typeof body.asOf !== 'string' || Number.isNaN(Date.parse(body.asOf))) fail('asOf');
  if (!Array.isArray(body.attention) || body.attention.length > 50) fail('attention must be a list');
  const known = [];
  for (const code of body.attention) {
    if (typeof code !== 'string') fail('an attention code must be text');
    if (ATTENTION_CODES.includes(code) && !known.includes(code)) known.push(code); // a code of a later contract is left out, never shown as a guess
  }
  return { asOf: body.asOf, attention: known };
}
