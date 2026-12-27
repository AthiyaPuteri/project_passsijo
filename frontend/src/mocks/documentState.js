import { documents as seed } from './data/index.js';
import { jakartaDay } from '../utils/dates.js';

/**
 * The documents of the mock: the dataset, and the monthly statements that were asked for (POST /accounts/{accountId}/statements), in memory. The rules are the backend's (documents.service.js, read only): the month must be
 * over in Asia/Jakarta and the run must have been active in it; asking again for the same run and month gives the document that is there.
 *
 * ASUMSI: the mock's "worker" is done before the next read, so the answer says PENDING and the list then says GENERATED. The month is compared with the real clock, not with the snapshot moment: the screen offers the months
 * that are over for the person looking at it.
 */
let requested = [];

export function resetDocumentMock() {
  requested = [];
}

export const documentsNow = () => [...requested, ...seed];
export const findDocumentNow = (documentId) => documentsNow().find((item) => item.documentId === documentId) ?? null;

/** @returns {{ problem: 'PERIOD_NOT_FINISHED' | 'PERIOD_OUTSIDE_RUN' } | { created: boolean, document: object }} */
export function requestStatement({ accountId, run, month }, now = new Date()) {
  if (month >= jakartaDay(now).slice(0, 7)) return { problem: 'PERIOD_NOT_FINISHED' };
  if (month < jakartaDay(run.startedAt).slice(0, 7) || (run.endedAt && month > jakartaDay(run.endedAt).slice(0, 7))) return { problem: 'PERIOD_OUTSIDE_RUN' };
  const existing = documentsNow().find((item) => item.accountId === accountId && item.paperRunId === run.paperRunId && item.period?.month === month);
  if (existing) return { created: false, document: existing };
  const [year, number] = month.split('-').map(Number);
  const documentId = 100 + requested.length;
  const createdAt = now.toISOString();
  const document = {
    documentId,
    accountId,
    paperRunId: run.paperRunId,
    documentType: 'MONTHLY_STATEMENT',
    orderId: null,
    period: { month, start: `${month}-01`, end: `${month}-${new Date(Date.UTC(year, number, 0)).getUTCDate()}` },
    versionNo: 1,
    templateVersion: 'SIM-DOC-1',
    isSimulated: true,
    dataCutoffAt: createdAt,
    status: 'GENERATED',
    sha256: 'e'.repeat(64),
    createdAt,
    generatedAt: createdAt,
    downloadPath: `/api/v1/documents/${documentId}/download`,
  };
  requested = [document, ...requested];
  return { created: true, document: { ...document, status: 'PENDING', sha256: null, generatedAt: null, downloadPath: null } };
}
