import { formatBusinessDate, formatInstant } from '../../utils/dates.js';
import { runName } from '../../utils/runs.js';

/**
 * Pure rules of the document screens (Batch 17b). No React, no network, no store. Every word comes from a field of the contract (utils/documentContract.js); nothing is made up:
 * a statement's month is its `period`, a confirmation's subject is its `orderId`, and the figures of an order are NOT repeated (the contract's Document has none).
 */
export const DOCUMENT_TABS = Object.freeze([
  Object.freeze({ type: null, label: 'Semua' }),
  Object.freeze({ type: 'TRADE_CONFIRMATION', label: 'Konfirmasi transaksi' }),
  Object.freeze({ type: 'MONTHLY_STATEMENT', label: 'Laporan bulanan' }),
]);

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** "2026-11" -> "November 2026" */
export function monthLabel(month) {
  const [year, number] = month.split('-');
  return `${MONTHS[Number(number) - 1]} ${year}`;
}

const STATUS = {
  PENDING: { tone: 'menunggu', label: 'Sedang dibuat', note: 'Belum bisa diunduh' },
  GENERATED: { tone: 'aktif', label: 'Siap', note: null },
  FAILED: { tone: 'turun', label: 'Gagal dibuat', note: 'Tidak dapat diunduh' },
};

function dateOf(instant) {
  try {
    return formatInstant(instant).split(', ')[0];
  } catch {
    return null;
  }
}

/**
 * "Run N" is the account's own count of its runs (`runNumber`, OpenAPI Account.activeRun and the runs of an account), never the run's id, which all accounts share (Batch 17b-PM, PM-04). A Document carries only
 * `paperRunId`, so the number comes from the runs of THIS account (`runNumbers`: paperRunId -> runNumber). When the run is not known the label is just "Run": the id is never shown in its place and no number is guessed.
 *
 * @param {ReturnType<typeof import('../../utils/documentContract.js').normalizeDocuments>['documents'][number]} document
 * @param {Map<number, number>} [runNumbers] the run numbers the account's runs gave
 * @returns {{ id: number, title: string, subtitle: string | null, run: string, created: string | null, createdInstant: string, status: { tone: string, label: string }, note: string | null, canDownload: boolean, sha256: string | null }}
 */
export function describeDocument(document, runNumbers = new Map()) {
  const status = STATUS[document.status];
  let title;
  let subtitle;
  if (document.documentType === 'MONTHLY_STATEMENT') {
    title = `Laporan bulanan ${monthLabel(document.period.month)}`;
    subtitle = `Periode ${formatBusinessDate(document.period.start)} – ${formatBusinessDate(document.period.end)}`;
  } else {
    title = 'Konfirmasi transaksi';
    subtitle = document.orderId === null ? null : `Order ${document.orderId}`;
  }
  if (document.versionNo > 1) subtitle = `${subtitle ? `${subtitle}, ` : ''}versi ${document.versionNo}`;
  return {
    id: document.documentId,
    title,
    subtitle,
    run: runName({ runNumber: runNumbers.get(document.paperRunId) ?? null }),
    created: dateOf(document.createdAt),
    createdInstant: document.createdAt,
    status: { tone: status.tone, label: status.label },
    note: status.note,
    canDownload: document.status === 'GENERATED',
    sha256: document.sha256,
  };
}

/** Words for a document that could not be downloaded. Never the server's text. `reload` says the list should be read again (its status may have changed). */
export function describeDownloadError(error) {
  const status = error?.status ?? null;
  const code = error?.code ?? '';
  if (code === 'DOCUMENT_NOT_READY') return { text: 'Dokumen ini belum siap diunduh. Daftar akan dimuat ulang.', reload: true };
  if (code === 'DOCUMENT_NOT_FOUND' || status === 404) return { text: 'Dokumen tidak ditemukan. Daftar akan dimuat ulang.', reload: true };
  if (code === 'DOCUMENT_FILE_UNAVAILABLE' || status === 503) return { text: 'File dokumen sedang tidak tersedia. Coba lagi nanti.', reload: false };
  if (code === 'INVALID_RESPONSE') return { text: 'File yang diterima bukan PDF yang valid, jadi tidak disimpan.', reload: false };
  if (code === 'DOWNLOAD_UNSUPPORTED' || code === 'DOWNLOAD_FAILED') return { text: 'Peramban tidak dapat menyimpan berkas ini. Coba lagi.', reload: false };
  if (code === 'REQUEST_TIMEOUT' || code === 'NETWORK_ERROR') return { text: 'Unduhan terputus. Periksa koneksi lalu coba lagi.', reload: false };
  if (status === 429) return { text: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.', reload: false };
  return { text: 'Dokumen belum dapat diunduh. Coba lagi.', reload: false };
}
