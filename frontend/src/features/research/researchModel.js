/**
 * Pure rules of the customer Research screens (Batch 20b). No React, no network, no store. Every word comes from a field of the contract (utils/researchContract.js); nothing is made up: there is NO article text, summary or version note.
 * A document is shown as METADATA and a PDF (decisions D-R1, D-R2). Trading ideas are not shown (D-R3).
 */
export const RESEARCH_PAGE_SIZE = 10;

export const TYPE_LABEL = Object.freeze({
  TRADING_IDEA: 'Ide trading',
  MARKET_BRIEF: 'Ringkasan pasar',
  COMPANY: 'Perusahaan',
  SECTOR: 'Sektor',
  DISCLOSURE: 'Pengungkapan',
  EDUCATION: 'Edukasi',
});
export const ACCESS_LABEL = Object.freeze({ PUBLIC: 'Terbuka untuk semua pelanggan', ENTITLED: 'Khusus pelanggan yang punya akses', INTERNAL: 'Internal' });
export const VERSION_STATUS_LABEL = Object.freeze({ PUBLISHED: 'Versi terbit terkini', SUPERSEDED: 'Sudah digantikan versi lebih baru' });
export const AUTHOR_TYPE_LABEL = Object.freeze({ INTERNAL_ANALYST: 'Analis internal', EXTERNAL_ANALYST: 'Analis eksternal', EDITORIAL: 'Tim editorial' });
export const AUTHOR_ROLE_LABEL = Object.freeze({ LEAD: 'Penulis utama', CO_AUTHOR: 'Penulis pendamping', REVIEWER: 'Peninjau' });

// The characters that can make text read differently from what it is (bidirectional overrides and isolates, invisible joiners). The server may keep what a publisher typed; this does not rely on it.
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/** Text of a document as it is DRAWN: without the characters above. Nothing is parsed as HTML, Markdown or a link. */
export const displayText = (text) => String(text).replace(UNSAFE, '');

/** "2 KB", "1,5 MB": the size the server says the PDF has. */
export function formatBytes(bytes) {
  if (!Number.isSafeInteger(bytes) || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1).replace('.', ',') : Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1).replace('.', ',')} MB`;
}

function describeVersion(version) {
  return {
    versionNo: version.versionNo,
    status: version.status,
    statusLabel: VERSION_STATUS_LABEL[version.status] ?? 'Versi',
    current: version.status === 'PUBLISHED',
    publishedAt: version.publishedAt,
    reportingPeriod: version.reportingPeriod === null ? null : displayText(version.reportingPeriod),
    sha256: version.sha256,
    fileAvailable: version.file.available,
    fileSize: formatBytes(version.file.sizeBytes),
  };
}

/** @param {ReturnType<typeof import('../../utils/researchContract.js').normalizeResearchListItem>} item */
export function describeResearchItem(item) {
  const version = item.currentVersion === null ? null : describeVersion(item.currentVersion);
  return {
    id: item.documentId,
    title: displayText(item.title),
    publisher: displayText(item.publisher),
    typeLabel: TYPE_LABEL[item.documentType] ?? 'Riset',
    accessClass: item.accessClass,
    accessLabel: ACCESS_LABEL[item.accessClass] ?? '',
    symbols: item.symbols.map(displayText),
    version,
  };
}

function describeAuthor(author) {
  return {
    id: author.authorId,
    name: displayText(author.displayName),
    organization: author.organization === null ? null : displayText(author.organization),
    typeLabel: AUTHOR_TYPE_LABEL[author.authorType] ?? 'Penulis',
    roleLabel: AUTHOR_ROLE_LABEL[author.role] ?? '',
    conflictDisclosure: author.conflictDisclosure === null ? null : displayText(author.conflictDisclosure),
  };
}

/**
 * The document as the detail page draws it. `selected` is the version on screen: the one asked for (`?version=`) when the document has it, else the current one; `null` when the document has no published version.
 * @param {ReturnType<typeof import('../../utils/researchContract.js').normalizeResearchDocument>} document
 * @param {{ version: ReturnType<typeof import('../../utils/researchContract.js').normalizeResearchVersionDetail> | null }} selection
 */
export function describeResearchDocument(document, selection) {
  const versions = document.versions.map(describeVersion);
  const selectedVersion = selection.version === null ? null : { ...describeVersion(selection.version), authors: selection.version.authors.map(describeAuthor) };
  return {
    id: document.documentId,
    title: displayText(document.title),
    publisher: displayText(document.publisher),
    typeLabel: TYPE_LABEL[document.documentType] ?? 'Riset',
    accessLabel: ACCESS_LABEL[document.accessClass] ?? '',
    licenseReference: document.licenseReference === null ? null : displayText(document.licenseReference),
    symbols: document.symbols.map(displayText),
    versions,
    selected: selectedVersion,
  };
}

/** The words of a failed read. A 404 is "not found" and says nothing more (a document that does not exist and one this customer may not read look the same). */
export function describeResearchError(error) {
  const status = error?.status ?? null;
  const code = error?.code ?? '';
  if (code === 'INVALID_RESPONSE') return 'Data yang diterima tidak dapat dibaca. Coba lagi sebentar lagi.';
  if (status === 403) return 'Akun ini tidak dapat membuka halaman Riset.';
  if (status === 429) return 'Terlalu banyak permintaan. Coba lagi sebentar lagi.';
  return 'Data Riset belum dapat dimuat. Coba lagi sebentar lagi.';
}
export const isMissing = (error) => error?.status === 404;

/** What a failed PDF download says, as words. Raw server text is never shown. `reload`: the page should read the document again. */
export function describeResearchDownloadError(error) {
  const status = error?.status ?? null;
  const code = error?.code ?? '';
  if (status === 404) return { text: 'Riset atau versi ini tidak ditemukan. Halaman akan dimuat ulang.', reload: true };
  if (code === 'FILE_NOT_AVAILABLE' || status === 409) return { text: 'File PDF versi ini belum tersedia. Halaman akan dimuat ulang.', reload: true };
  if (code === 'FILE_UNAVAILABLE' || status === 503) return { text: 'File PDF sedang tidak tersedia. Coba lagi nanti.', reload: false };
  if (code === 'INVALID_RESPONSE') return { text: 'File yang diterima bukan PDF yang valid atau tidak cocok dengan versinya, jadi tidak disimpan.', reload: false };
  if (code === 'DOWNLOAD_UNSUPPORTED' || code === 'DOWNLOAD_FAILED') return { text: 'Peramban tidak dapat menyimpan berkas ini. Coba lagi.', reload: false };
  if (code === 'REQUEST_TIMEOUT' || code === 'NETWORK_ERROR') return { text: 'Unduhan terputus. Periksa koneksi lalu coba lagi.', reload: false };
  if (status === 401) return { text: 'Sesi Anda berakhir. Masuk kembali untuk mengunduh.', reload: false };
  if (status === 429) return { text: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.', reload: false };
  return { text: 'PDF belum dapat diunduh. Coba lagi.', reload: false };
}
