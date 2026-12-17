import { AppError } from '../../services/appError.js';
import { formatIDR, isCanonicalMoney } from '../../utils/money.js';
import { groupDigits } from './ticketModel.js';

/**
 * What a failed GET /orders/estimate means for the ticket. PURE: no React, no request, no store.
 *
 * - 'refused': the server checked the order and would not take it as it is (`field` says which field to change, null when neither). Asking again with the same values gives the same answer.
 * - 'failed': there is no answer about the order (a paused service, missing market data, no connection, an answer that could not be read). It says nothing about the order and may be asked again.
 *
 * The figures come from the answer's details and are shown only when they are well formed. The server's own message is never shown (it is English and not written for the customer).
 */
const money = (value) => (isCanonicalMoney(value) ? formatIDR(value) : null);
const shares = (value) => (Number.isSafeInteger(value) && value >= 0 ? `${groupDigits(String(value))} lembar` : null);

const ISSUES = {
  INVALID_LOT_MULTIPLE: (v) => ['lots', shares(v.lotSize) ? `Jumlah harus kelipatan ${shares(v.lotSize)}.` : 'Jumlah harus kelipatan ukuran lot.'],
  INVALID_PRICE_STEP: (v) => ['price', money(v.priceStep) ? `Di tingkat harga ini, harga harus kelipatan ${money(v.priceStep)}.` : 'Harga tidak sesuai kelipatan harga.'],
  PRICE_OUTSIDE_LIMIT: (v) => ['price', money(v.lowerLimit) && money(v.upperLimit) ? `Harga di luar batas harian. Isi antara ${money(v.lowerLimit)} dan ${money(v.upperLimit)}.` : 'Harga di luar batas harian.'],
  ORDER_VALUE_TOO_LARGE: (v) => ['lots', money(v.maxOrderValue) ? `Nilai satu order paling banyak ${money(v.maxOrderValue)}.` : 'Nilai order terlalu besar.'],
  FEES_EXCEED_VALUE: () => ['lots', 'Biaya order ini lebih besar dari nilai jualnya. Tambah jumlah lot.'],
};

const CONFLICTS = {
  INSUFFICIENT_BUYING_POWER: (v) => ['lots', money(v.required) && money(v.available) ? `Daya beli tidak cukup: butuh ${money(v.required)} termasuk biaya, tersedia ${money(v.available)}.` : 'Daya beli tidak cukup untuk order ini.'],
  INSUFFICIENT_SHARES: (v) => ['lots', shares(v.available) ? `Saham yang bisa dijual hanya ${shares(v.available)}.` : 'Saham yang bisa dijual tidak cukup.'],
  INSTRUMENT_SUSPENDED: () => [null, 'Saham ini sedang dihentikan sementara dan tidak menerima order.'],
  PAPER_RUN_CLOSED: () => [null, 'Periode simulasi ini sudah berakhir. Pilih periode yang aktif, lalu isi order lagi.'],
  ACCOUNT_NOT_ACTIVE: () => [null, 'Akun ini sedang tidak dapat dipakai untuk order.'],
};

const UNAVAILABLE = {
  SERVICE_PAUSED: 'Pengiriman order sedang dihentikan sementara oleh pengelola simulasi.',
  TRADING_RULES_MISSING: 'Aturan perdagangan saham ini belum tersedia di server.',
  FEE_SCHEDULE_MISSING: 'Tarif biaya belum tersedia di server.',
  CALENDAR_NOT_AVAILABLE: 'Kalender bursa belum memuat hari perdagangan berikutnya.',
  SETTLEMENT_CALENDAR_MISSING: 'Kalender bursa belum memuat hari penyelesaian untuk order ini.',
  MARKET_DATA_UNAVAILABLE: 'Harga acuan saham ini belum tersedia.',
};

const refused = ([field, message]) => ({ kind: 'refused', field, message });

/** @returns {{ kind: 'refused', field: 'price' | 'lots' | null, message: string } | { kind: 'failed', message: string }} */
export function describeEstimateFailure(error) {
  if (error instanceof AppError) {
    if (error.status === 400) {
      const known = error.details.fieldErrors.find((item) => Object.hasOwn(ISSUES, item.issue ?? ''));
      return refused(known ? ISSUES[known.issue](known.values ?? {}) : [null, 'Server menolak isian order. Periksa harga dan jumlah.']);
    }
    if (error.status === 409 && Object.hasOwn(CONFLICTS, error.code)) return refused(CONFLICTS[error.code](error.details.values));
    if (error.status === 404) return refused([null, 'Akun, periode simulasi, atau saham ini tidak ditemukan. Muat ulang halaman.']);
    if (Object.hasOwn(UNAVAILABLE, error.code)) return { kind: 'failed', message: `${UNAVAILABLE[error.code]} Coba lagi nanti.` };
  }
  return { kind: 'failed', message: 'Perkiraan biaya belum dapat dimuat. Tidak ada order yang dikirim.' };
}
