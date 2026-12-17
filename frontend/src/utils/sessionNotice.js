// Only allowlisted codes and application copy can enter the store.
const messages = Object.freeze({
  SIGNED_OUT: 'Anda sudah keluar.',
  SIGN_OUT_UNCONFIRMED: 'Anda sudah keluar dari aplikasi. Server belum mengonfirmasi bahwa sesi telah berakhir.',
  REFRESH_TOKEN_INVALID: 'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.',
  REFRESH_TOKEN_REUSED: 'Demi keamanan, sesi Anda diakhiri. Masuk lagi untuk melanjutkan.',
  SESSION_EXPIRED: 'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.',
  SESSION_ENDED: 'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.',
  REFRESH_USER_MISMATCH: 'Sesi tidak dapat dikonfirmasi. Masuk lagi untuk melanjutkan.',
  TOKEN_INVALID: 'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.',
  TOKEN_EXPIRED: 'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.',
  AUTH_REQUIRED: 'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.',
  REFRESH_SIGN_OUT_PENDING: 'Sesi tidak dapat diperbarui karena proses keluar belum selesai di browser ini. Masuk lagi untuk melanjutkan.',
  REFRESH_LOCK_UNAVAILABLE: 'Sesi tidak dapat diperbarui dengan aman di browser ini. Masuk lagi untuk melanjutkan.',
});

export function createSessionNotice(reason, generation, { explicitSignOut = false } = {}) {
  if (typeof reason !== 'string' || !Object.hasOwn(messages, reason)) return null;
  let kind = 'sessionEnded';
  if (reason === 'SIGN_OUT_UNCONFIRMED') kind = 'signOutUnconfirmed';
  else if (reason === 'SIGNED_OUT' || explicitSignOut) kind = 'signedOut';
  return Object.freeze({ kind, reason, message: messages[reason], generation });
}
