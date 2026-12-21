import { deepFreeze } from './freeze.js';

/**
 * The synthetic risk questionnaire of the mock (Batch 18d), shaped like GET /risk-questionnaire (OpenAPI schema RiskQuestionnaire). The wording is a FIXTURE, written to follow the shape and the scale of the backend's
 * questionnaire; it is NOT the real questions and the app never hardcodes any of it: the screen draws whatever the API answers. The points exist only here, in the mock's "server": the API never sends them.
 *
 * ASUMSI: the scoring (the sum of the chosen options' points, as a share of the maximum, 0 to 100; below 40 CONSERVATIVE, below 70 MODERATE, otherwise AGGRESSIVE) and the validity of 12 months follow the OpenAPI text and the backend rules
 * (backend/src/modules/onboarding/onboarding.rules.js, read only). The real values may differ.
 */
export const QUESTIONNAIRE_VERSION = 'SIM-RQ-3';
export const SCORING_VERSION = 'SIM-RS-3';
export const VALIDITY_MONTHS = 12;
export const DISCLAIMER = 'Jawaban ini hanya untuk simulasi di BIONS. Tidak ada jawaban benar atau salah.';

export const QUESTIONS = deepFreeze([
  { id: 'q1', text: 'Apa tujuan utama Anda berlatih berinvestasi?', options: [{ code: 'A', text: 'Menjaga nilai uang, tidak mau rugi', points: 0 }, { code: 'B', text: 'Pertumbuhan yang seimbang', points: 1 }, { code: 'C', text: 'Pertumbuhan setinggi mungkin', points: 2 }] },
  { id: 'q2', text: 'Berapa lama Anda berencana menyimpan investasi?', options: [{ code: 'A', text: 'Kurang dari 1 tahun', points: 0 }, { code: 'B', text: '1 sampai 5 tahun', points: 1 }, { code: 'C', text: 'Lebih dari 5 tahun', points: 2 }] },
  { id: 'q3', text: 'Jika nilai portofolio simulasi Anda turun 20% dalam sebulan, apa yang Anda lakukan?', options: [{ code: 'A', text: 'Menjual semuanya', points: 0 }, { code: 'B', text: 'Menunggu dan tidak melakukan apa-apa', points: 1 }, { code: 'C', text: 'Membeli lagi selagi harga turun', points: 2 }] },
  { id: 'q4', text: 'Seberapa berpengalaman Anda dengan saham?', options: [{ code: 'A', text: 'Belum pernah', points: 0 }, { code: 'B', text: 'Kurang dari 2 tahun', points: 1 }, { code: 'C', text: '2 tahun atau lebih', points: 2 }] },
  { id: 'q5', text: 'Berapa bagian dari tabungan Anda yang siap ditaruh di saham?', options: [{ code: 'A', text: 'Kurang dari 10%', points: 0 }, { code: 'B', text: '10% sampai 30%', points: 1 }, { code: 'C', text: 'Lebih dari 30%', points: 2 }] },
]);
