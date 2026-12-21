import { PENDING_APPLICATION_STATUSES } from '../../utils/onboardingContract.js';

/**
 * The application and activation steps as PURE functions (Batch 18d, FigCraft s12/s13). The balance, the run number and the account are only ever what the SERVER said: nothing here invents, converts or defaults a figure (D-10).
 */
const STATUS_WORDS = Object.freeze({
  DRAFT: 'Draf', SUBMITTED: 'Diajukan', UNDER_REVIEW: 'Sedang ditinjau', ACTION_REQUIRED: 'Perlu tindakan', APPROVED: 'Disetujui', REJECTED: 'Ditolak', WITHDRAWN: 'Ditarik',
});
/** The word for a status the server sent. */
export const describeApplicationStatus = (status) => STATUS_WORDS[status] ?? 'Status tidak dikenal';
export const isPendingApplication = (application) => application !== null && PENDING_APPLICATION_STATUSES.includes(application.status);

/**
 * May the customer submit the application NOW? Each reason is written for the screen; the first one that holds is shown. The backend stays the final authority (it answers 403 TERMS_NOT_ACCEPTED, RISK_PROFILE_*, 409 ACCOUNT_ALREADY_EXISTS).
 * @param {{ terms: object | null, assessment: object | null, hasAccount: boolean, sessionValid: boolean, status: string }} input status: the local application status
 * @returns {{ allowed: boolean, reason: string | null }}
 */
export function describeEligibility({ terms, assessment, hasAccount, sessionValid, status }) {
  if (!sessionValid) return { allowed: false, reason: 'Sesi Anda tidak tersedia. Masuk lagi untuk melanjutkan.' };
  if (hasAccount) return { allowed: false, reason: 'Akun simulasi sudah ada, jadi tidak perlu mengajukan lagi.' };
  if (terms === null || terms.permitted !== true) return { allowed: false, reason: 'Ketentuan belum tercatat disetujui di server.' };
  if (assessment === null || assessment.status !== 'CURRENT') return { allowed: false, reason: 'Profil risiko yang berlaku belum ada di server.' };
  if (status === 'submitting') return { allowed: false, reason: 'Pengajuan sedang dikirim. Tunggu jawabannya.' };
  if (status === 'uncertain') return { allowed: false, reason: 'Hasil pengajuan sebelumnya belum pasti. Periksa dulu; pengajuan tidak dikirim lagi dari sini.' };
  return { allowed: true, reason: null };
}

/** The text of a definite refusal of the application. Unknown server errors are NOT worded as "not created": they are uncertain and reach the hook as such. */
export function describeApplicationError(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  if (error?.status === 403 && code === 'TERMS_NOT_ACCEPTED') return 'Server belum mencatat persetujuan ketentuan Anda. Tidak ada akun yang dibuat.';
  if (error?.status === 403 && code === 'RISK_PROFILE_REQUIRED') return 'Server belum memiliki profil risiko Anda. Tidak ada akun yang dibuat.';
  if (error?.status === 403 && code === 'RISK_PROFILE_EXPIRED') return 'Profil risiko Anda sudah kedaluwarsa. Isi ulang profil risiko; tidak ada akun yang dibuat.';
  if (error?.status === 409 && code === 'ACCOUNT_ALREADY_EXISTS') return 'Akun simulasi sudah ada di server.';
  if (error?.status === 409 && code === 'IDEMPOTENCY_KEY_REUSED') return 'Pengajuan ini bentrok dengan pengajuan lain dengan kunci yang sama. Muat ulang halaman untuk melihat keadaan di server.';
  if (error?.status === 400) return 'Server tidak menerima pengajuan ini. Periksa nama akun, lalu coba lagi.';
  if (error?.status === 401) return 'Sesi Anda tidak dapat mengajukan akun. Masuk lagi, lalu periksa keadaan akun Anda.';
  if (error?.status === 429) return 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.';
  return 'Pengajuan belum dapat dikonfirmasi. Periksa keadaan akun Anda sebelum mengulang.';
}
