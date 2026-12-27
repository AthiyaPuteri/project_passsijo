import { translate } from '../../i18n/translate.js';
import { formatBusinessDate, formatInstant } from '../../utils/dates.js';
import { runName } from '../../utils/runs.js';
import { DOCUMENT_MESSAGES } from './messages.js';

const wordsOf = (language) => (key, values) => translate(DOCUMENT_MESSAGES, language, key, values);

/**
 * Pure rules of the document screens (Batch 17b). No React, no network, no store. Every word comes from a field of the contract (utils/documentContract.js); nothing is made up:
 * a statement's month is its `period`, a confirmation's subject is its `orderId`, and the figures of an order are NOT repeated (the contract's Document has none).
 */
export const DOCUMENT_TABS = Object.freeze([
  Object.freeze({ type: null, key: 'tab.all' }),
  Object.freeze({ type: 'TRADE_CONFIRMATION', key: 'tab.TRADE_CONFIRMATION' }),
  Object.freeze({ type: 'MONTHLY_STATEMENT', key: 'tab.MONTHLY_STATEMENT' }),
]);


/** "2026-11" -> "November 2026" */
export function monthLabel(month, language = 'id') {
  const [year, number] = month.split('-');
  return `${wordsOf(language)(`month.${Number(number)}`)} ${year}`;
}

const STATUS = {
  PENDING: { tone: 'menunggu', note: true },
  GENERATED: { tone: 'aktif', note: false },
  FAILED: { tone: 'turun', note: true },
};

function dateOf(instant, language) {
  try {
    return formatInstant(instant, { language }).split(', ')[0];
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
export function describeDocument(document, runNumbers = new Map(), language = 'id') {
  const status = STATUS[document.status];
  const say = wordsOf(language);
  let title;
  let subtitle;
  if (document.documentType === 'MONTHLY_STATEMENT') {
    title = say('monthly', { month: monthLabel(document.period.month, language) });
    subtitle = say('period', { from: formatBusinessDate(document.period.start, { language }), to: formatBusinessDate(document.period.end, { language }) });
  } else {
    title = say('title.TRADE_CONFIRMATION');
    subtitle = document.orderId === null ? null : say('order', { id: document.orderId });
  }
  if (document.versionNo > 1) subtitle = `${subtitle ? `${subtitle}, ` : ''}${say('version', { no: document.versionNo })}`;
  return {
    id: document.documentId,
    title,
    subtitle,
    run: runName({ runNumber: runNumbers.get(document.paperRunId) ?? null }),
    created: dateOf(document.createdAt, language),
    createdInstant: document.createdAt,
    status: { tone: status.tone, label: say(`status.${document.status}`) },
    note: status.note ? say(`note.${document.status}`) : null,
    canDownload: document.status === 'GENERATED',
    sha256: document.sha256,
  };
}

/** Words for a document that could not be downloaded. Never the server's text. `reload` says the list should be read again (its status may have changed). */
export function describeDownloadError(error, language = 'id') {
  const status = error?.status ?? null;
  const code = error?.code ?? '';
  const say = (key) => translate(DOCUMENT_MESSAGES, language, `download.${key}`);
  if (code === 'DOCUMENT_NOT_READY') return { text: say('DOCUMENT_NOT_READY'), reload: true };
  if (code === 'DOCUMENT_NOT_FOUND' || status === 404) return { text: say('notFound'), reload: true };
  if (code === 'DOCUMENT_FILE_UNAVAILABLE' || status === 503) return { text: say('unavailable'), reload: false };
  if (code === 'INVALID_RESPONSE') return { text: say('INVALID_RESPONSE'), reload: false };
  if (code === 'DOWNLOAD_UNSUPPORTED' || code === 'DOWNLOAD_FAILED') return { text: say('save'), reload: false };
  if (code === 'REQUEST_TIMEOUT' || code === 'NETWORK_ERROR') return { text: say('network'), reload: false };
  if (status === 429) return { text: say('429'), reload: false };
  return { text: say('failed'), reload: false };
}
