import { ACCOUNT_ID } from './anchor.js';
import { deepFreeze } from './freeze.js';

/**
 * The customer's documents (GET /api/v1/accounts/{accountId}/documents, schema Document), newest first. Every document is a simulation (`isSimulated` true).
 *
 * ASUMSI (the contract gives the shape only): which documents exist, their ids and dates, the `sha256` values (fixed fixture texts, NOT the hash of the sample PDF the
 * mock serves), `templateVersion` and `dataCutoffAt`. Ids 1-3 and 4 are GENERATED, 5 is PENDING and 6 is FAILED; document 2 is the one whose file the mock calls
 * unavailable (503 DOCUMENT_FILE_UNAVAILABLE), to show that state. The orders named are mock orders; nothing about their fills is repeated here.
 */
const sha = (digit) => digit.repeat(64);
const base = { accountId: ACCOUNT_ID, templateVersion: 'SIM-DOC-1', isSimulated: true };

const confirmation = (fields) => ({
  ...base,
  documentType: 'TRADE_CONFIRMATION',
  period: null,
  versionNo: 1,
  sha256: fields.status === 'GENERATED' ? sha(fields.hex) : null,
  generatedAt: fields.status === 'GENERATED' ? fields.createdAt : null,
  downloadPath: fields.status === 'GENERATED' ? `/api/v1/documents/${fields.documentId}/download` : null,
  dataCutoffAt: fields.createdAt,
  ...fields,
});

export const documents = deepFreeze([
  confirmation({ documentId: 5, paperRunId: 2, orderId: 7, status: 'PENDING', createdAt: '2026-12-10T06:50:00Z' }),
  confirmation({ documentId: 4, paperRunId: 2, orderId: 3, status: 'GENERATED', createdAt: '2026-12-02T09:00:00Z', hex: 'a' }),
  confirmation({ documentId: 6, paperRunId: 1, orderId: 2, status: 'FAILED', createdAt: '2026-11-25T09:00:00Z', versionNo: 2 }),
  confirmation({ documentId: 2, paperRunId: 1, orderId: 2, status: 'GENERATED', createdAt: '2026-11-24T09:00:00Z', hex: 'b' }),
  {
    ...base,
    documentId: 3,
    paperRunId: 1,
    documentType: 'MONTHLY_STATEMENT',
    orderId: null,
    period: { month: '2026-11', start: '2026-11-01', end: '2026-11-30' },
    versionNo: 1,
    dataCutoffAt: '2026-11-30T17:00:00Z',
    status: 'GENERATED',
    sha256: sha('c'),
    createdAt: '2026-11-30T17:05:00Z',
    generatedAt: '2026-11-30T17:06:00Z',
    downloadPath: '/api/v1/documents/3/download',
  },
  confirmation({ documentId: 1, paperRunId: 1, orderId: 1, status: 'GENERATED', createdAt: '2026-11-09T09:00:00Z', hex: 'd' }),
]);

/** The document with this id, or null (a document that is not the user's is also null: the contract answers 404 for it). */
export const findDocument = (documentId) => documents.find((item) => item.documentId === documentId) ?? null;

/** The document whose file the mock calls missing or damaged (503 DOCUMENT_FILE_UNAVAILABLE). ASUMSI: a mock choice, not data. */
export const UNAVAILABLE_FILE_DOCUMENT_ID = 2;
