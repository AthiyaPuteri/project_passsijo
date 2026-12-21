import { describeAuthError } from '../../services/authErrors.js';
import { PASSWORD_MAX_BYTES, USERNAME_MAX, USERNAME_MIN, registrationProblems } from '../../utils/registerContract.js';
import { formatTime } from '../../utils/dates.js';

/**
 * What the registration screen says, as pure functions (Batch 18b). No React, no network. The server's own text is never shown: every message below is
 * written here, so a proxy page or an unexpected payload can not reach the screen.
 *
 * Two rules the wording follows:
 *  - D-02: the minimum length of a password is the SERVER's rule (it depends on its configuration), so no number is promised for it. The only length
 *    this screen states is the one it can verify: at most 72 bytes.
 *  - D-03 / D-04: registering records NO consent, and no legal text is shown or invented here. The notice below says so.
 */

export const REGISTER_COPY = Object.freeze({
  title: 'Buat akun',
  intro: 'Gratis. Semua saldo di dalamnya uang virtual.',
  usernameHint: `${USERNAME_MIN}–${USERNAME_MAX} karakter: huruf kecil, angka, titik, atau garis bawah. Contoh: raka.d`,
  emailHint: 'Kode masuk dari perangkat baru dikirim ke alamat ini.',
  passwordHint: 'Pakai sandi yang tidak Anda pakai di layanan lain, terutama aplikasi bank.',
  consentNote: 'Membuat akun belum mencatat persetujuan apa pun. Ketentuan yang berlaku ditampilkan dan dimintai persetujuan Anda pada langkah persiapan, setelah Anda masuk.',
  afterNote: 'Setelah akun dibuat, Anda masuk, lalu ada beberapa langkah persiapan sebelum mulai berlatih.',
  uncertain: 'Status pendaftaran belum dapat dipastikan. Coba masuk menggunakan akun yang baru dibuat. Jika belum bisa, periksa kembali isian Anda atau hubungi Bantuan.',
});

const FIELD_TEXT = Object.freeze({
  username: {
    required: 'Nama pengguna wajib diisi.',
    pattern: `Nama pengguna ${USERNAME_MIN}–${USERNAME_MAX} karakter dan hanya berisi huruf kecil, angka, titik, atau garis bawah.`,
  },
  email: {
    required: 'Email wajib diisi.',
    format: 'Tulis alamat email yang lengkap, tanpa spasi. Contoh: nama@contoh.id',
    tooLong: 'Alamat email terlalu panjang.',
  },
  password: {
    required: 'Sandi wajib diisi.',
    tooLong: `Sandi terlalu panjang. Maksimal ${PASSWORD_MAX_BYTES} byte (sekitar ${PASSWORD_MAX_BYTES} karakter biasa).`,
    tooShort: 'Sandi terlalu pendek. Gunakan sandi yang lebih panjang.',
  },
});

/**
 * The messages of what the client itself found wrong.
 * @param {{ username?: unknown, email?: unknown, password?: unknown }} values
 * @returns {{ username?: string, email?: string, password?: string }}
 */
export function describeFormProblems(values) {
  const problems = registrationProblems(values);
  const messages = {};
  for (const [field, problem] of Object.entries(problems)) messages[field] = FIELD_TEXT[field][problem];
  return messages;
}

const FIELDS = ['username', 'email', 'password'];

/**
 * What a failed registration means for the screen.
 *
 *   kind 'aborted'      the user left; nothing to show (message is null)
 *   kind 'uncertain'    the server may have created the account (timeout, lost connection, ANY 5xx, gateway page, unreadable answer): NEVER a reason to send again by itself. The contract documents only 400, 409 and 429 for a
 *                       registration, so a 5xx is not a promise that nothing was created (REG-08, Batch 18c)
 *   kind 'fields'       the server refused the data: `fieldErrors` says which field
 *   kind 'rateLimited'  429, with the time the user may try again when the server said how long
 *   kind 'failed'       anything else
 *
 * @param {unknown} error an AppError
 * @param {number} now milliseconds (read by the caller inside an event handler)
 */
export function describeRegisterFailure(error, now) {
  const info = describeAuthError(error);
  const base = { kind: 'failed', tone: 'error', message: 'Pendaftaran belum berhasil. Periksa isian Anda, lalu coba lagi.', fieldErrors: {}, retryAt: null, requestId: info.requestId ?? null };
  if (info.kind === 'aborted') return { ...base, kind: 'aborted', message: null };
  const status = error?.status ?? null;
  if (error?.outcomeUncertain === true || (status !== null && status >= 500)) return { ...base, kind: 'uncertain', tone: 'warning', message: REGISTER_COPY.uncertain };

  const code = typeof error?.code === 'string' ? error.code : '';
  if (status === 409 && code === 'USERNAME_TAKEN') {
    return { ...base, kind: 'fields', message: 'Nama pengguna ini sudah dipakai.', fieldErrors: { username: 'Nama pengguna ini sudah dipakai. Pilih nama lain.' } };
  }
  if (status === 409 && code === 'EMAIL_TAKEN') {
    return { ...base, kind: 'fields', message: 'Email ini sudah terdaftar.', fieldErrors: { email: 'Email ini sudah terdaftar. Masuk dengan akun yang sudah ada, atau pakai email lain.' } };
  }
  if (status === 400) {
    const fieldErrors = {};
    for (const item of error?.details?.fieldErrors ?? []) {
      if (!FIELDS.includes(item.field) || fieldErrors[item.field]) continue;
      if (item.field === 'password') fieldErrors.password = item.issue === 'TOO_LONG' ? FIELD_TEXT.password.tooLong : FIELD_TEXT.password.tooShort;
      else fieldErrors[item.field] = item.field === 'username' ? FIELD_TEXT.username.pattern : FIELD_TEXT.email.format;
    }
    const known = Object.keys(fieldErrors).length > 0;
    return { ...base, kind: 'fields', message: known ? 'Periksa isian yang ditandai.' : 'Data pendaftaran tidak diterima. Periksa kembali isian Anda.', fieldErrors };
  }
  if (status === 429) {
    const seconds = Number.isInteger(error?.retryAfterSeconds) && error.retryAfterSeconds > 0 ? error.retryAfterSeconds : null;
    const retryAt = seconds === null ? null : now + seconds * 1000;
    const message = retryAt === null
      ? 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.'
      : `Terlalu banyak percobaan. Anda bisa mencoba lagi pukul ${formatTime(new Date(retryAt).toISOString()).replace(' WIB', '')} WIB.`;
    return { ...base, kind: 'rateLimited', tone: 'warning', message, retryAt };
  }
  return base;
}
