import { ApiError } from './apiClient';

/**
 * Pastikan jawaban sukses berisi data yang diharapkan. Bila tidak, INVALID_RESPONSE. Untuk kiriman itu berarti hasilnya
 * belum pasti: server mungkin sudah memprosesnya, jadi key tidak boleh dilepas.
 *
 * @template T
 * @param {T} value
 * @param {(value: any) => boolean} isExpected
 * @returns {T}
 */
export function requireReply(value, isExpected) {
  if (!isExpected(value)) throw new ApiError({ code: 'INVALID_RESPONSE' });
  return value;
}

/** Jawaban daftar akun, order, posisi, atau transfer: tanpa `data`, layar akan berkata "belum ada" padahal jawabannya rusak. */
export const requireList = (body) => requireReply(body, (value) => Array.isArray(value?.data));
