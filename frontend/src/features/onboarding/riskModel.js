/**
 * The risk questionnaire step as PURE functions (Batch 18d, FigCraft s11). Nothing here knows a question: the text, the options and the order come from GET /risk-questionnaire. Nothing here scores: the SERVER classifies the answers (riskBand).
 * Unsubmitted answers live only in the memory of the step (D-06): no storage.
 */

/** @param {Array<{ id: string }>} questions @param {Record<string, string>} answers */
export const answeredCount = (questions, answers) => questions.filter((question) => typeof answers[question.id] === 'string').length;

/** The ids of the questions that have no answer yet, in the server's order. */
export const missingQuestions = (questions, answers) => questions.filter((question) => typeof answers[question.id] !== 'string').map((question) => question.id);

/** The index of the first question without an answer, or -1 when every one has one. */
export const firstUnanswered = (questions, answers) => questions.findIndex((question) => typeof answers[question.id] !== 'string');

/** Keeps only the answers that are an option of a question of THIS questionnaire (a reloaded questionnaire may differ: an answer to a question or option that is gone is dropped, never carried over). */
export function keepValidAnswers(questions, answers) {
  const kept = {};
  for (const question of questions) {
    const value = answers[question.id];
    if (typeof value === 'string' && question.options.some((option) => option.code === value)) kept[question.id] = value;
  }
  return kept;
}

/** "Pertanyaan 2 dari 5": the position, 1-based, and the share for the bar. */
export const describeProgress = (index, total) => ({ label: `Pertanyaan ${index + 1} dari ${total}`, percent: total === 0 ? 0 : Math.round(((index + 1) / total) * 100) });

const BANDS = Object.freeze({ CONSERVATIVE: 'Konservatif', MODERATE: 'Moderat', AGGRESSIVE: 'Agresif' });
/** The word for a band the server sent (the band itself is the server's). */
export const describeBand = (band) => BANDS[band] ?? 'Tidak dikenal';

/** The text of a definite refusal of the risk write. An uncertain outcome is worded by the hook. */
export function describeRiskError(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  if (error?.status === 409 && code === 'QUESTIONNAIRE_OUTDATED') return 'Pertanyaan diperbarui saat Anda mengisi. Pertanyaan terbaru sudah dimuat; jawaban yang masih cocok dipertahankan, periksa sisanya.';
  if (error?.status === 400) return 'Server tidak menerima jawaban ini. Pertanyaan dimuat ulang; periksa setiap jawaban.';
  if (error?.status === 403) return 'Akun ini tidak dapat mengisi profil risiko.';
  if (error?.status === 401) return 'Sesi Anda tidak dapat mencatat jawaban ini. Masuk lagi, lalu coba lagi.';
  if (error?.status === 429) return 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.';
  return 'Jawaban belum dapat dicatat. Coba lagi.';
}
