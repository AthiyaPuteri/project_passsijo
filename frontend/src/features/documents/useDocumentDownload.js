import { useCallback, useEffect, useRef, useState } from 'react';
import { downloadFromResult } from '../../services/download.js';
import { getDocumentApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeDownloadError } from './documentModel.js';

const generationNow = () => useAuthStore.getState().generation;

/**
 * The PDF download of one document at a time (Batch 17b). The user pressed "Unduh PDF" on a row of THE LIST: the document is fetched by its id through the authenticated read transport
 * (GET /documents/{id}/download, as a Blob; the token never leaves the transport), checked (a PDF with the right type, not empty, the hash of the list), and only then handed to the browser
 * under a safe name (services/download.js: the name from Content-Disposition is sanitized, with "BIONS-dokumen-{id}.pdf" as the fallback). No URL is built from a name, no link of the server is opened.
 *
 * Rules: one download at a time (a second press is ignored); a download that finishes after the session changed or the screen went away is NOT saved (the document may belong to the
 * previous session); the notice says what happened in words (the server's own text is never shown); a status the list did not know (not ready, not found) asks the list to be read again.
 *
 * @param {{ reload: () => unknown }} options `reload` reads the document list again
 * @returns {{ busyId: number | null, notice: null | { tone: 'success' | 'error', text: string }, download: (row: { id: number, sha256: string | null, title: string }) => Promise<void>, clearNotice: () => void }}
 */
export function useDocumentDownload({ reload }) {
  const api = getDocumentApi();
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const controller = useRef(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort(); // a download is a read: stopping it changes nothing on the server
    };
  }, []);

  const download = useCallback(async (row) => {
    if (busy.current) return;
    busy.current = true;
    const generation = generationNow();
    const abort = new AbortController();
    controller.current = abort;
    setBusyId(row.id);
    setNotice(null);
    const current = () => mounted.current && generationNow() === generation;
    try {
      const result = await api.downloadDocument({ documentId: row.id, expectedSha256: row.sha256, signal: abort.signal });
      if (!current()) return; // not saved: it may be the previous session's document
      const saved = downloadFromResult(result, `BIONS-dokumen-${row.id}.pdf`);
      if (current()) setNotice({ tone: 'success', text: `${row.title} disimpan sebagai ${saved.filename}.` });
    } catch (error) {
      if (!current() || error?.code === 'REQUEST_ABORTED') return;
      const words = describeDownloadError(error);
      setNotice({ tone: 'error', text: words.text });
      if (words.reload) reload();
    } finally {
      busy.current = false;
      if (mounted.current && generationNow() === generation) setBusyId(null);
    }
  }, [api, reload]);

  return { busyId, notice, download, clearNotice: () => setNotice(null) };
}
