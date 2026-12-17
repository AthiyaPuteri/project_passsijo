import { deepFreeze } from './freeze.js';

/**
 * Research the customer may read (GET /api/v1/research, schema ResearchListItem), newest publication first. Two fictional documents
 * by a fictional team, with the titles of the FigCraft "Beranda" frame.
 *
 * ASUMSI: the file and hash of a version are omitted (the list shape in the contract has them, the dashboard does not read them);
 * publisher and document types are invented.
 */
export const research = deepFreeze([
  {
    documentId: 101,
    title: 'Membaca order limit: kapan order Anda terisi',
    publisher: 'Tim Riset BIONS',
    documentType: 'EDUCATION',
    accessClass: 'PUBLIC',
    symbols: [],
    currentVersion: { versionNo: 2, status: 'PUBLISHED', publishedAt: '2026-12-08T03:00:00Z', reportingPeriod: null },
  },
  {
    documentId: 102,
    title: 'Settlement T+2: kapan saham dan uang berpindah',
    publisher: 'Tim Riset BIONS',
    documentType: 'EDUCATION',
    accessClass: 'PUBLIC',
    symbols: [],
    currentVersion: { versionNo: 1, status: 'PUBLISHED', publishedAt: '2026-12-02T03:00:00Z', reportingPeriod: null },
  },
]);
