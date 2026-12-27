import { defineMessages } from '../i18n/translate.js';

/** The words of these screens, in both languages (src/i18n/README.md). */
export const SESSION_NOTICE_MESSAGES = defineMessages({
  id: {
    SIGNED_OUT: 'Anda sudah keluar',
    SIGN_OUT_UNCONFIRMED: 'Anda sudah keluar dari aplikasi. Server belum mengonfirmasi bahwa sesi telah berakhir.',
    ended: 'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.',
    REFRESH_TOKEN_REUSED: 'Demi keamanan, sesi Anda diakhiri. Masuk lagi untuk melanjutkan.',
    REFRESH_USER_MISMATCH: 'Sesi tidak dapat dikonfirmasi. Masuk lagi untuk melanjutkan.',
    REFRESH_SIGN_OUT_PENDING: 'Sesi tidak dapat diperbarui karena proses keluar belum selesai di browser ini. Masuk lagi untuk melanjutkan.',
    REFRESH_LOCK_UNAVAILABLE: 'Sesi tidak dapat diperbarui dengan aman di browser ini. Masuk lagi untuk melanjutkan.',
  },
  en: {
    SIGNED_OUT: 'You have signed out',
    SIGN_OUT_UNCONFIRMED: 'You have left the app. The server has not yet confirmed that the session ended.',
    ended: 'Your session has ended. Sign in again to go on.',
    REFRESH_TOKEN_REUSED: 'For your security, your session was ended. Sign in again to go on.',
    REFRESH_USER_MISMATCH: 'The session could not be confirmed. Sign in again to go on.',
    REFRESH_SIGN_OUT_PENDING: 'The session can not be renewed because a sign-out has not finished in this browser. Sign in again to go on.',
    REFRESH_LOCK_UNAVAILABLE: 'The session can not be renewed safely in this browser. Sign in again to go on.',
  },
});
