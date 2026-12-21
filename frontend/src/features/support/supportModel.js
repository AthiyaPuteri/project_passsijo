/**
 * Pure rules of the customer Support screens (Batch 19b). No React, no network, no store. Every word comes from a field of the contract (utils/supportContract.js); nothing is made up.
 *
 * The statuses are the four of the contract. The customer can change none of them (there is no such operation): OPEN and ASSIGNED are "ongoing", RESOLVED and CLOSED are "finished". CLOSED exists in the schema
 * but the backend does not set it yet; it is worded as finished without inventing how a case gets there.
 */
import { MAX_OPEN_CASES, MESSAGE_LIMITS, SUBJECT_LIMITS, SUPPORT_CUSTOMER_CATEGORIES, supportTextProblem } from '../../utils/supportContract.js';

export const SUPPORT_PAGE_SIZE = 10;

export const CATEGORY_LABEL = Object.freeze({
  ACCOUNT: 'Akun',
  TRADING: 'Order dan perdagangan',
  FUNDING: 'Dana virtual',
  TECHNICAL: 'Masalah teknis',
  AI: 'Asisten AI',
  COMMUNITY: 'Komunitas',
  APPEAL: 'Banding moderasi',
  OTHER: 'Lainnya',
});

/** status -> the words, the badge tone, whether the case is still ongoing, and one sentence of what it means for the customer. */
export const STATUS_INFO = Object.freeze({
  OPEN: { label: 'Menunggu tim', tone: 'menunggu', ongoing: true, hint: 'Pertanyaan Anda sudah diterima dan belum diambil oleh tim BIONS.' },
  ASSIGNED: { label: 'Sedang ditangani', tone: 'aktif', ongoing: true, hint: 'Seorang anggota tim BIONS sedang menangani pertanyaan ini.' },
  RESOLVED: { label: 'Selesai', tone: 'netral', ongoing: false, hint: 'Tim BIONS menandai pertanyaan ini selesai.' },
  CLOSED: { label: 'Ditutup', tone: 'netral', ongoing: false, hint: 'Pertanyaan ini sudah ditutup.' },
});

// The characters that can make text read differently from what it is (bidirectional overrides and isolates, the invisible joiners the server also removes). The server removes them; this does not rely on that.
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/** Text of a case as it is DRAWN: the same text without the characters above. Line breaks stay; nothing is parsed as HTML, Markdown or a link. */
export const displayText = (text) => String(text).replace(/\r\n?/g, '\n').replace(UNSAFE, '');

const statusOf = (status) => STATUS_INFO[status] ?? { label: 'Status tidak dikenal', tone: 'netral', ongoing: false, hint: '' };

/** @param {ReturnType<typeof import('../../utils/supportContract.js').normalizeSupportCase>} supportCase */
export function describeCase(supportCase) {
  const status = statusOf(supportCase.status);
  return {
    id: supportCase.caseId,
    number: supportCase.caseNumber,
    subject: displayText(supportCase.subject),
    categoryLabel: CATEGORY_LABEL[supportCase.category] ?? 'Lainnya',
    status: supportCase.status,
    statusLabel: status.label,
    statusTone: status.tone,
    statusHint: status.hint,
    ongoing: status.ongoing,
    openedAt: supportCase.openedAt,
    firstRespondedAt: supportCase.firstRespondedAt,
    resolvedAt: supportCase.resolvedAt,
    orderId: supportCase.orderId,
    paperTransferId: supportCase.paperTransferId,
  };
}

/** The message history of a case: the customer's own words and the team's, told apart by WORDS (not only by colour or side). */
export function describeMessages(messages) {
  return messages.map((message) => ({
    id: message.messageId,
    fromCustomer: message.authorType === 'CUSTOMER',
    authorLabel: message.authorType === 'CUSTOMER' ? 'Anda' : 'Tim BIONS',
    body: displayText(message.body),
    createdAt: message.createdAt,
  }));
}

export const describeCaseDetail = (supportCase) => ({ ...describeCase(supportCase), messages: describeMessages(supportCase.messages) });

/** The words of a failed read of the list or of one case. A 404 is the same for a case that does not exist and for the case of another customer. */
export function describeSupportError(error) {
  const status = error?.status ?? null;
  const code = error?.code ?? '';
  if (code === 'INVALID_RESPONSE') return 'Data yang diterima tidak dapat dibaca. Coba lagi sebentar lagi.';
  if (status === 403) return 'Akun ini tidak dapat membuka halaman Bantuan pelanggan.';
  if (status === 429) return 'Terlalu banyak permintaan. Coba lagi sebentar lagi.';
  return 'Data Bantuan belum dapat dimuat. Coba lagi sebentar lagi.';
}

/** @returns {boolean} the server said "no such case" (a missing case and another customer's case look the same) */
export const isCaseMissing = (error) => error?.status === 404;

// ---------------------------------------------------------------------------------------------- the writes (Batch 19c)
/** The topics a customer may choose (D-S4): the seven of the contract, not APPEAL. The words are the customer's; the value is the contract's. */
export const TOPIC_CHOICES = Object.freeze(['ACCOUNT', 'TRADING', 'FUNDING', 'TECHNICAL', 'AI', 'COMMUNITY', 'OTHER'].map((value) => Object.freeze({ value, label: CATEGORY_LABEL[value] })));

export const EMPTY_OPEN_DRAFT = Object.freeze({ category: '', subject: '', message: '' });

const PROBLEM_WORDS = {
  subject: { empty: 'Tulis judul pertanyaan.', short: 'Judul minimal 5 karakter.', long: 'Judul terlalu panjang: paling banyak 400 karakter.' },
  message: { empty: 'Tulis pesan Anda.', short: 'Tulis pesan Anda.', long: 'Pesan terlalu panjang: paling banyak 4.000 karakter (huruf non-Latin dan emoji dihitung lebih besar).' },
  body: { empty: 'Tulis balasan Anda.', short: 'Tulis balasan Anda.', long: 'Balasan terlalu panjang: paling banyak 4.000 karakter (huruf non-Latin dan emoji dihitung lebih besar).' },
};

/** The problems of what the customer typed, in words, by field. Nothing is changed: the text that is sent is the text that was typed. */
export function checkOpenDraft(draft) {
  const errors = {};
  if (!SUPPORT_CUSTOMER_CATEGORIES.includes(draft.category)) errors.category = 'Pilih topik pertanyaan.';
  const subject = supportTextProblem(draft.subject, SUBJECT_LIMITS);
  if (subject) errors.subject = PROBLEM_WORDS.subject[subject];
  const message = supportTextProblem(draft.message, MESSAGE_LIMITS);
  if (message) errors.message = PROBLEM_WORDS.message[message];
  return errors;
}

export function checkReplyDraft(text) {
  const problem = supportTextProblem(text, MESSAGE_LIMITS);
  return problem ? { body: PROBLEM_WORDS.body[problem] } : {};
}

/** What a failed write says, as words and as a KIND: 'uncertain' (the server may have done it), 'limit', 'closed', 'missing', 'session', 'invalid', 'forbidden', 'busy' or 'failed'. Raw server text is never shown. */
export function describeWriteFailure(error, { what }) {
  const status = error?.status ?? null;
  const code = error?.code ?? '';
  const noun = what === 'reply' ? 'balasan' : 'pertanyaan';
  if (code === 'REQUEST_ABORTED') return { kind: 'session', text: 'Sesi Anda berubah saat pengiriman. Masuk kembali, lalu periksa sebelum mengirim lagi.' };
  if (error?.outcomeUncertain === true || (status !== null && status >= 500)) {
    return { kind: 'uncertain', text: `Status pengiriman ${noun} belum dapat dipastikan. Periksa ${what === 'reply' ? 'percakapan' : 'daftar pertanyaan'} sebelum mencoba mengirim kembali.` };
  }
  if (status === 409 && code === 'TOO_MANY_OPEN_CASES') return { kind: 'limit', text: `Anda sudah punya ${MAX_OPEN_CASES} pertanyaan yang belum selesai. Tunggu jawaban tim, atau tambahkan pesan pada salah satunya, sebelum mengirim yang baru.` };
  if (status === 409 && code === 'CASE_CLOSED') return { kind: 'closed', text: 'Pertanyaan ini sudah selesai dan tidak menerima balasan baru. Kirim pertanyaan baru bila masih perlu bantuan.' };
  if (status === 404) return { kind: 'missing', text: what === 'reply' ? 'Pertanyaan ini tidak ditemukan.' : 'Pertanyaan tidak dapat dikirim karena data terkait tidak ditemukan.' };
  if (status === 401) return { kind: 'session', text: 'Sesi Anda berakhir. Masuk kembali untuk melanjutkan.' };
  if (status === 403) return { kind: 'forbidden', text: 'Akun ini tidak dapat mengirim pertanyaan ke Bantuan pelanggan.' };
  if (status === 429) return { kind: 'busy', text: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.' };
  if (status === 400) return { kind: 'invalid', text: 'Isian belum diterima server. Periksa judul, topik, dan pesan Anda.' };
  return { kind: 'failed', text: `${what === 'reply' ? 'Balasan' : 'Pertanyaan'} belum dapat dikirim. Isian Anda masih tersimpan di layar; coba lagi sebentar lagi.` };
}

const normal = (text) => displayText(text).normalize('NFC').trim();

/**
 * EVIDENCE, not proof, after an unclear "open": the cases on the first page that have the same subject and topic and are still ongoing, opened within ten minutes of the attempt. The contract gives no key that ties a case to a request, so
 * a case that matches may be another one with the same words. The customer decides; nothing is opened for them.
 * @returns {Array<ReturnType<typeof describeCase>>}
 */
export function findPossibleCases(cases, { subject, category, attemptedAt }) {
  const wanted = normal(subject);
  return cases.filter((item) => item.category === category && normal(item.subject) === wanted && (item.status === 'OPEN' || item.status === 'ASSIGNED')
    && Math.abs(Date.parse(item.openedAt) - attemptedAt) <= 10 * 60_000).map(describeCase);
}

/** After an unclear reply: whether the thread shows a message of the customer with the same text. Same words are NOT proof that this send made it (the customer may have written the same twice). */
export function hasSameCustomerMessage(messages, text) {
  const wanted = normal(text);
  return messages.some((message) => message.authorType === 'CUSTOMER' && normal(message.body) === wanted);
}
