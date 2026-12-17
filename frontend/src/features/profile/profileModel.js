import { formatInstant } from '../../utils/dates.js';

/** Words of the profile screens. Pure: no React, no store, no request. Nothing of the server's own error text is ever shown. */

/** "Nadia P." -> "NP". */
export const initialsOf = (name) => String(name ?? '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join('').toUpperCase() || '?';

/** The calendar day of an instant in Jakarta, "14 Sep 2026". */
export const dayOf = (instant) => formatInstant(instant).split(',')[0];

const number = new Intl.NumberFormat('id-ID');
export const formatCount = (value) => number.format(value);

/** What a badge says. NONE has no words: most profiles have none. */
export const BADGE_WORDS = Object.freeze({ OFFICIAL: 'Akun resmi', APPROVED_ANALYST: 'Analis disetujui' });

/** What became of my own post when it is not published. Other people never get these states. */
export const STATUS_WORDS = Object.freeze({ HELD_FOR_REVIEW: 'Menunggu pemeriksaan', HIDDEN: 'Disembunyikan moderator', REMOVED: 'Diturunkan moderator' });

/** What the writer of a post has to know about its state; null for a post that everybody can read. The moderator's own words are there only when a person wrote them (utils/profileContract.js). */
export function describeStatus(post) {
  const noun = post.parentPostId === null ? 'postingan' : 'balasan';
  const reason = post.moderation?.reason ? ` Alasan moderator: ${post.moderation.reason}` : '';
  if (post.status === 'HELD_FOR_REVIEW') return `Hanya Anda yang bisa melihat ${noun} ini sampai moderator selesai memeriksanya.${reason}`;
  if (post.status !== 'PUBLISHED') return `Hanya Anda yang masih bisa melihat ${noun} ini. Isinya tidak dapat diubah lagi.${reason}`;
  return post.moderation?.action === 'WARN' && reason ? `Moderator memberi peringatan untuk ${noun} ini.${reason}` : null;
}

/** My post or reply that can still be changed (backend: authorCanEdit). */
export const canEdit = (post) => post.isMine && (post.status === 'PUBLISHED' || post.status === 'HELD_FOR_REVIEW');

export const REACTION_WORDS = Object.freeze({ LIKE: 'Suka', USEFUL: 'Berguna' });

export const RESEARCH_WORDS = Object.freeze({ SUPPORTS: 'Mendukung riset', DISCUSSES: 'Membahas riset', DISPUTES: 'Menyanggah riset' });

export const REASON_WORDS = Object.freeze({
  MISLEADING: 'Informasi menyesatkan',
  GUARANTEED_PROFIT: 'Menjanjikan keuntungan pasti',
  MANIPULATION: 'Ajakan memengaruhi harga',
  SUSPECTED_INSIDER_INFORMATION: 'Diduga informasi orang dalam',
  SPAM: 'Spam atau promosi berulang',
  ABUSE: 'Kasar atau melecehkan',
  IMPERSONATION: 'Menyamar sebagai orang lain',
  OTHER: 'Alasan lain',
});

/** The failure of a read. */
export function describeReadError(error) {
  if (error?.code === 'INVALID_RESPONSE') return 'Data yang diterima tidak dapat dibaca. Coba lagi sebentar lagi.';
  if (error?.status === 403) return 'Akun Anda tidak memiliki akses ke data ini.';
  if (error?.status === 429) return 'Terlalu banyak permintaan. Coba lagi sebentar lagi.';
  return 'Data belum dapat dimuat. Coba lagi sebentar lagi.';
}

const WRITE_ERRORS = {
  PROFILE_REQUIRED: 'Buat profil komunitas dulu.',
  BLOCKED: 'Tindakan ini tidak tersedia untuk profil ini.',
  CUSTOMERS_ONLY: 'Tindakan ini hanya untuk akun nasabah.',
  PROFILE_NOT_FOUND: 'Profil ini sudah tidak ada. Muat ulang halaman.',
  POST_NOT_FOUND: 'Postingan ini sudah tidak tersedia. Muat ulang halaman.',
  POST_NOT_PUBLISHED: 'Postingan ini sudah tidak tersedia. Muat ulang halaman.',
  REVISION_NOT_FOUND: 'Postingan ini sudah berubah. Muat ulang halaman, lalu laporkan versi yang Anda lihat.',
  ALREADY_REPORTED: 'Anda sudah melaporkan versi postingan ini.',
  CANNOT_REPORT_OWN_POST: 'Anda tidak dapat melaporkan postingan sendiri.',
  TOKEN_EXPIRED: 'Sesi Anda baru diperbarui dan perubahan belum tersimpan. Coba sekali lagi.', // a write is never sent again by itself (ADR 0005, D-1)
};

/** The failure of a change. Sending any of them again does nothing twice, so "try again" is always safe. */
export function describeWriteError(error) {
  if (Object.hasOwn(WRITE_ERRORS, error?.code ?? '')) return WRITE_ERRORS[error.code];
  if (error?.status === 429) return 'Terlalu banyak permintaan. Coba lagi sebentar lagi.';
  if (error?.outcomeUncertain) return 'Belum pasti apakah perubahan tersimpan. Coba lagi: mengulang tidak akan menggandakannya.';
  return 'Perubahan belum tersimpan. Coba lagi sebentar lagi.';
}

const HANDLE_ISSUES = {
  HANDLE_RESERVED: 'Handle ini mirip akun resmi BIONS. Pilih yang lain.',
  HANDLE_FORMAT: 'Gunakan 3 sampai 30 huruf kecil, angka, atau garis bawah (_).',
};
const FIELD_PROBLEMS = { handle: 'Handle ini tidak dapat dipakai. Pilih yang lain.', displayName: 'Nama ini tidak dapat dipakai. Perpendek atau ubah.', bio: 'Bio ini tidak dapat disimpan. Perpendek atau ubah.' };

/** The failure of saving the form, per field; `form` when it is about none of them. */
export function describeProfileProblem(error) {
  if (error?.code === 'HANDLE_TAKEN') return { handle: 'Handle ini sudah dipakai orang lain. Pilih yang lain.' };
  const problems = {};
  for (const { field, issue } of error?.details?.fieldErrors ?? []) {
    if (Object.hasOwn(FIELD_PROBLEMS, field ?? '')) problems[field] = (field === 'handle' && HANDLE_ISSUES[issue]) || FIELD_PROBLEMS[field];
  }
  if (Object.keys(problems).length > 0) return problems;
  if (error?.code === 'HANDLE_NOT_ALLOWED') return { handle: FIELD_PROBLEMS.handle };
  return { form: describeWriteError(error) };
}
