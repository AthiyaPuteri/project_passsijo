import { AppError, ERROR_CODES } from './appError.js';

/**
 * Turns the failure of an authentication call into one small, safe description for the screens.
 *
 * - The text is written here, in Indonesian. The server's own `message` is NEVER shown (it is English and not for users).
 * - The login answers are deliberately alike: every wrong password, unknown user and locked account is
 *   INVALID_CREDENTIALS, so this layer must not try to tell them apart.
 * - Nothing secret is copied: no password, code, token or challenge id.
 *
 * Codes come from backend/docs/openapi.yaml and the backend identity module (read only).
 */

/** 401 codes that mean "the access token ended, a refresh may help" (used by the transport in a later batch). */
export const REFRESHABLE_CODES = Object.freeze(['TOKEN_EXPIRED']);

/** Codes that mean "this session is over: sign in again". */
export const SESSION_END_CODES = Object.freeze([
  'TOKEN_INVALID',
  'AUTH_REQUIRED',
  'SESSION_ENDED',
  'SESSION_EXPIRED',
  'REFRESH_TOKEN_INVALID',
  'REFRESH_TOKEN_REUSED',
  'REFRESH_USER_MISMATCH',
]);

/**
 * The refresh was NOT run because the browser can not coordinate tabs (no Web Locks, or the browser would not give a lock;
 * refreshLock.js, Batch 8c-3). Approved policy (FE guide §9.3): fail closed and ask for a new sign-in. Nothing was sent, so the
 * session was neither refreshed nor revoked. Describing it as "endsSession" only TELLS the caller what the policy asks for;
 * this module clears nothing and redirects nowhere (that is Batch 8c-5).
 */
export const REFRESH_LOCK_UNAVAILABLE_CODE = 'REFRESH_LOCK_UNAVAILABLE';

/** Codes after which the code screen can not continue: the user must start again with the password. */
const RESTART_LOGIN_CODES = Object.freeze(['TOO_MANY_ATTEMPTS', 'CODE_EXPIRED', 'CODE_CHALLENGE_ENDED', 'CODE_CHALLENGE_INVALID', 'CODE_NOT_SENT']);

const TEXT = Object.freeze({
  aborted: null,
  network: 'Tidak dapat terhubung ke server. Periksa koneksi Anda, lalu coba lagi.',
  timeout: 'Server terlalu lama menjawab. Coba lagi sebentar lagi.',
  uncertain: 'Kami belum dapat memastikan hasilnya. Muat ulang halaman untuk memeriksa apakah Anda sudah masuk.',
  validation: 'Periksa data yang dimasukkan.',
  invalidCredentials: 'Nama pengguna atau sandi tidak cocok.',
  deviceRevoked: 'Perangkat ini sudah dihapus dari akun Anda. Masuk lagi, dan kami akan meminta kode verifikasi.',
  verificationUnavailable: 'Akun ini belum punya alamat email untuk menerima kode. Hubungi Bantuan.',
  tooManyCodes: 'Terlalu banyak kode yang diminta. Coba lagi nanti.',
  tooManyRequests: 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.',
  codeNotSent: 'Kode belum dapat dikirim ke email Anda. Masuk lagi untuk mencoba.',
  codeInvalid: 'Kode salah. Periksa kode di email Anda.',
  tooManyAttempts: 'Terlalu banyak percobaan kode. Masuk lagi untuk meminta kode baru.',
  codeExpired: 'Kode sudah kedaluwarsa. Masuk lagi untuk meminta kode baru.',
  challengeEnded: 'Langkah verifikasi sudah berakhir. Masuk lagi untuk melanjutkan.',
  tokenExpired: 'Sesi perlu diperbarui.',
  verificationDeferred: 'Verifikasi sesi sedang ditunda. Coba lagi setelah waktu tunggu.',
  verificationExhausted: 'Sesi tidak dapat diverifikasi saat ini. Masuk lagi untuk melanjutkan.',
  sessionEnded: 'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.',
  refreshUnavailable: 'Sesi tidak dapat diperbarui dengan aman di browser ini. Masuk lagi untuk melanjutkan.',
  authLockUnavailable: 'Autentikasi tidak dapat dijalankan dengan aman di browser ini.',
  sessionReused: 'Demi keamanan, sesi Anda diakhiri. Masuk lagi untuk melanjutkan.',
  originNotAllowed: 'Permintaan ditolak karena asal halaman tidak diizinkan.',
  forbidden: 'Akun Anda tidak dapat melakukan tindakan ini.',
  accountNotAllowed: 'Akun ini tidak dapat membuka aplikasi web BIONS.',
  unavailable: 'Layanan sedang sibuk atau tidak dapat dihubungi. Coba lagi sebentar lagi.',
  unknown: 'Terjadi kesalahan. Coba lagi.',
});

/**
 * @typedef {object} AuthErrorInfo
 * @property {string} kind stable name for the screen to branch on
 * @property {string | null} message user-facing Indonesian text (null: show nothing, for example an aborted request)
 * @property {number | null} retryAfterSeconds from Retry-After (429, 503), when valid
 * @property {number | null} attemptsLeft wrong-code attempts that remain (kind "codeInvalid")
 * @property {boolean} restartLogin the code screen can not continue: go back to the password step. Only for the steps of a sign-in that
 *   is in progress (a challenge); never for a failure of an already signed-in session
 * @property {boolean} endsSession the session is over: clear it and sign in again. Only for failures of an established session.
 *   The two flags are never both true: they belong to different moments (during a sign-in / after it)
 * @property {Array<{ field: string | null, issue: string | null }>} fieldErrors body fields the server rejected (kind "validation")
 * @property {string | null} requestId reference to quote to support
 */

function info(kind, source, extra = {}) {
  return Object.freeze({
    kind,
    message: Object.hasOwn(TEXT, kind) ? TEXT[kind] : TEXT.unknown,
    retryAfterSeconds: source.retryAfterSeconds ?? null,
    attemptsLeft: null,
    restartLogin: false,
    endsSession: false,
    fieldErrors: [],
    requestId: source.requestId ?? null,
    ...extra,
  });
}

/**
 * Describe the failure of an authentication call.
 * @param {unknown} error normally an AppError from the HTTP client
 * @returns {AuthErrorInfo}
 */
export function describeAuthError(error) {
  const source = error instanceof AppError ? error : new AppError('unknown', { code: ERROR_CODES.UNKNOWN_ERROR });
  const { code, status } = source;

  if (code === ERROR_CODES.REQUEST_ABORTED) return info('aborted', source);
  if (code === ERROR_CODES.REQUEST_TIMEOUT) return info(source.outcomeUncertain ? 'uncertain' : 'timeout', source);
  if (code === ERROR_CODES.NETWORK_ERROR) return info(source.outcomeUncertain ? 'uncertain' : 'network', source);

  if (code === 'VALIDATION_FAILED' || (status === 400 && code !== 'MALFORMED_JSON')) {
    const fieldErrors = source.details.fieldErrors.filter((item) => item.location === 'body' || item.location === null).map((item) => ({ field: item.field, issue: item.issue }));
    return info('validation', source, { fieldErrors });
  }

  if (code === 'INVALID_CREDENTIALS') return info('invalidCredentials', source);
  if (code === 'DEVICE_REVOKED') return info('deviceRevoked', source);
  if (code === 'VERIFICATION_UNAVAILABLE') return info('verificationUnavailable', source);
  if (code === 'TOO_MANY_CODES') return info('tooManyCodes', source);
  if (code === 'CODE_NOT_SENT') return info('codeNotSent', source, { restartLogin: true });

  if (code === 'CODE_INVALID') {
    const left = source.details.values.attemptsLeft;
    return info('codeInvalid', source, { attemptsLeft: Number.isInteger(left) && left >= 0 ? left : null });
  }
  if (code === 'TOO_MANY_ATTEMPTS') return info('tooManyAttempts', source, { restartLogin: true });
  if (code === 'CODE_EXPIRED') return info('codeExpired', source, { restartLogin: true });
  if (code === 'CODE_CHALLENGE_ENDED' || code === 'CODE_CHALLENGE_INVALID') return info('challengeEnded', source, { restartLogin: true });

  if (code === 'VERIFICATION_DEFERRED') return info('verificationDeferred', source);
  if (code === 'VERIFICATION_EXHAUSTED') return info('verificationExhausted', source);
  // These descriptions provide display hints. sessionPolicy applies the operation and credential checks.
  if (REFRESHABLE_CODES.includes(code)) return info('tokenExpired', source);
  if (code === 'AUTH_LOCK_UNAVAILABLE') return info('authLockUnavailable', source);
  if (code === REFRESH_LOCK_UNAVAILABLE_CODE) return info('refreshUnavailable', source, { endsSession: true });
  if (code === 'REFRESH_TOKEN_REUSED') return info('sessionReused', source, { endsSession: true });
  if (SESSION_END_CODES.includes(code)) return info('sessionEnded', source, { endsSession: true });

  if (code === 'ACCOUNT_NOT_ALLOWED') return info('accountNotAllowed', source);
  if (code === 'ORIGIN_NOT_ALLOWED') return info('originNotAllowed', source);
  if (status === 429) return info('tooManyRequests', source);
  if (status === 403) return info('forbidden', source);
  if (status === 503 || (status !== null && status >= 500)) return info('unavailable', source);
  return info('unknown', source);
}

/** Whether the code means "the code screen can not continue". Exposed for the screens and tests. */
export const restartsLogin = (code) => RESTART_LOGIN_CODES.includes(code);
