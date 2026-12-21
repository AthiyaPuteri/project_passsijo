import { useCallback, useEffect, useRef, useState } from 'react';
import { getStaffResearchWriteApi } from '../../services/staffServices.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { classifyStaffWriteFailure } from '../../utils/staffWriteOutcome.js';
import { checkAuthorInput, checkDocumentInput, checkGrantInput, checkPdfFile, checkPdfSignature, checkPlain, checkReportingPeriod, checkSchedule, checkVersionAuthors, checkWorkflowReason, WORKFLOW_ACTIONS } from '../../utils/staffResearchContract.js';
import { describeResearchRefusal } from './staffResearchModel.js';

/**
 * The Staff Research writes, one at a time. A write starts only when the person asks for it, is sent ONCE (a second call while one is running is ignored: `busy` is a ref, so a double click or a second Enter can not start two), is never
 * retried and never undone, and nothing is changed on the screen before the server answers (no optimistic document, version, status, grant or file). The answer of a write that arrives after the screen is gone (another session, another page) is
 * dropped. Every call returns `{ outcome, data }`: 'success' (the server confirmed; `data` is its answer), 'refused' (the contract's own refusal: nothing was done), 'uncertain' (it can not be said: the draft stays, nothing more is sent, the person is
 * offered a read), 'invalid' (the form is not valid: nothing was sent; `problems` says why) or 'ignored' (another write is running, or the session changed). What a person typed lives only in the form and in this call: it is never kept here,
 * never logged and never put in browser storage, and a PDF is only ever held as the file the person chose (never read into text or storage).
 * @param {{ onApplied?: (kind: string, data: unknown) => void }} options
 */
export function useResearchActions({ onApplied } = {}) {
  const [running, setRunning] = useState(null); // 'upload' | 'document' | 'version' | 'workflow' | 'grant' | 'revoke' | 'author'
  const [refusal, setRefusal] = useState(null); // { kind, message, refreshHelps }
  const [problems, setProblems] = useState({});
  const [notice, setNotice] = useState(null); // { kind: 'success' | 'uncertain', action }
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const run = useCallback(async (kind, send) => {
    if (busy.current) return { outcome: 'ignored' };
    const generation = useAuthStore.getState().generation;
    busy.current = true;
    setRunning(kind);
    setRefusal(null);
    setProblems({});
    setNotice(null);
    const mine = () => alive.current && useAuthStore.getState().generation === generation;
    try {
      const data = await send(generation);
      if (!mine()) return { outcome: 'ignored' };
      setNotice({ kind: 'success', action: kind });
      onApplied?.(kind, data);
      return { outcome: 'success', data };
    } catch (error) {
      if (!mine()) return { outcome: 'ignored' };
      const outcome = classifyStaffWriteFailure(error);
      if (outcome === 'uncertain') {
        setNotice({ kind: 'uncertain', action: kind });
        return { outcome: 'uncertain' };
      }
      setRefusal(outcome === 'not-sent' ? { kind, message: 'Permintaan tidak terkirim karena sesi berubah atau isian tidak valid. Tidak ada yang diubah.' } : { kind, ...describeResearchRefusal(error, kind) });
      return { outcome: 'refused' };
    } finally {
      busy.current = false;
      if (alive.current) setRunning(null);
    }
  }, [onApplied]);

  const invalid = (found) => {
    setProblems(found);
    return { outcome: 'invalid' };
  };
  const api = getStaffResearchWriteApi;

  /** @param {File} file the PDF the person chose (checked: a PDF type and name, not empty, within the advisory size, "%PDF-" at its start) */
  const uploadPdf = useCallback(async (file) => {
    if (busy.current) return { outcome: 'ignored' };
    const shape = checkPdfFile(file);
    if (!shape.ok) return invalid({ file: shape.problem });
    if ((await checkPdfSignature(file)) === false) return invalid({ file: 'Isi berkas bukan PDF (tanda awal "%PDF-" tidak ditemukan).' });
    return run('upload', (generation) => api().uploadPdf({ file, generation }));
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const createDocument = useCallback(async (draft) => {
    if (busy.current) return { outcome: 'ignored' };
    const checked = checkDocumentInput(draft, { creating: true });
    if (!checked.ok) return invalid(checked.problems);
    return run('document', (generation) => api().createDocument({ body: checked.body, generation }));
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateDocument = useCallback(async ({ documentId, draft, changed }) => {
    if (busy.current) return { outcome: 'ignored' };
    const checked = checkDocumentInput(draft, { creating: false, changed });
    if (!checked.ok) return invalid(checked.problems);
    return run('document', (generation) => api().updateDocument({ documentId, body: checked.body, generation }));
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  /** @param {{ documentId: number, draft: { fileId: string, reportingPeriod: string, authors: object[] }, knownAuthors: object[] }} input */
  const createVersion = useCallback(async ({ documentId, draft, knownAuthors }) => {
    if (busy.current) return { outcome: 'ignored' };
    const found = {};
    const fileId = /^[1-9]\d{0,15}$/.test(String(draft.fileId).trim()) ? Number(String(draft.fileId).trim()) : null;
    if (fileId === null) found.fileId = 'Isi ID berkas dari unggahan Anda (bilangan bulat positif).';
    const authors = checkVersionAuthors(draft.authors, knownAuthors);
    if (!authors.ok) found.authors = authors.problems;
    const period = checkReportingPeriod(draft.reportingPeriod);
    if (!period.ok) found.reportingPeriod = period.problem;
    if (Object.keys(found).length > 0) return invalid(found);
    return run('version', (generation) => api().createVersion({ documentId, body: { fileId, authors: authors.value, ...(period.value === null ? {} : { reportingPeriod: period.value }) }, generation }));
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Sends only what differs from the version that is shown: the file, the period, the authors. */
  const updateVersion = useCallback(async ({ documentId, versionNo, draft, version, knownAuthors }) => {
    if (busy.current) return { outcome: 'ignored' };
    const found = {};
    const body = {};
    const fileId = /^[1-9]\d{0,15}$/.test(String(draft.fileId).trim()) ? Number(String(draft.fileId).trim()) : null;
    if (fileId === null) found.fileId = 'Isi ID berkas dari unggahan Anda (bilangan bulat positif).';
    else if (fileId !== version.file?.fileId) body.fileId = fileId;
    const period = checkReportingPeriod(draft.reportingPeriod);
    if (!period.ok) found.reportingPeriod = period.problem;
    else if ((period.value ?? null) !== (version.reportingPeriod ?? null)) body.reportingPeriod = period.value;
    const authors = checkVersionAuthors(draft.authors, knownAuthors);
    if (!authors.ok) found.authors = authors.problems;
    else if (JSON.stringify(authors.value) !== JSON.stringify(version.authors.map((author) => ({ authorId: author.authorId, role: author.role, conflictDisclosure: author.conflictDisclosure })))) body.authors = authors.value;
    if (Object.keys(found).length === 0 && Object.keys(body).length === 0) found.form = 'Tidak ada yang diubah.';
    if (Object.keys(found).length > 0) return invalid(found);
    return run('version', (generation) => api().updateVersion({ documentId, versionNo, body, generation }));
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  /** @param {{ documentId: number, versionNo: number, action: string, reason: string, schedule: string }} input `schedule` is a local date and time as typed, only for approve */
  const workflow = useCallback(async ({ documentId, versionNo, action, reason, schedule }) => {
    if (busy.current) return { outcome: 'ignored' };
    const found = {};
    if (!WORKFLOW_ACTIONS.includes(action)) found.action = 'Langkah tidak dikenal.';
    const why = checkWorkflowReason(action, reason);
    if (!why.ok) found.reason = why.problem;
    const when = action === 'approve' ? checkSchedule(schedule) : { ok: true, value: null };
    if (!when.ok) found.schedule = when.problem;
    if (Object.keys(found).length > 0) return invalid(found);
    const body = { action, ...(why.value === null ? {} : { reason: why.value }), ...(when.value === null ? {} : { scheduledPublishAt: when.value }) };
    return run('workflow', (generation) => api().workflow({ documentId, versionNo, body, generation }));
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const createGrant = useCallback(async ({ documentId, draft }) => {
    if (busy.current) return { outcome: 'ignored' };
    const checked = checkGrantInput(draft);
    if (!checked.ok) return invalid(checked.problems);
    return run('grant', (generation) => api().createGrant({ documentId, body: checked.body, generation }));
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const revokeGrant = useCallback(async ({ documentId, grantId, reason }) => {
    if (busy.current) return { outcome: 'ignored' };
    const checked = checkPlain(reason, { max: 400, maxBytes: 400, required: true, label: 'Alasan' });
    if (!checked.ok) return invalid({ reason: checked.problem });
    return run('revoke', (generation) => api().revokeGrant({ documentId, grantId, body: { reason: checked.value }, generation }));
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const createAuthor = useCallback(async (draft) => {
    if (busy.current) return { outcome: 'ignored' };
    const checked = checkAuthorInput(draft);
    if (!checked.ok) return invalid(checked.problems);
    return run('author', (generation) => api().createAuthor({ body: checked.body, generation }));
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  return { running, refusal, problems, setProblems, notice, uploadPdf, createDocument, updateDocument, createVersion, updateVersion, workflow, createGrant, revokeGrant, createAuthor, clearNotice: () => setNotice(null), clearRefusal: () => { setRefusal(null); setProblems({}); } };
}
