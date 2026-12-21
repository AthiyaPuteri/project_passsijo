import { useCallback, useEffect, useRef, useState } from 'react';
import { downloadBlob } from '../../services/download.js';
import { getStaffResearchApi } from '../../services/staffServices.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeDownloadError } from './staffResearchModel.js';

const generationNow = () => useAuthStore.getState().generation;

/**
 * The two READS on a research file, each on the publisher's explicit press and one at a time:
 *   - `checkFile(fileId)`  the scan state of an upload of THIS publisher (GET /uploads/{fileId}). It is read when asked and NEVER on a timer: there is no polling in this batch. PENDING is shown as "not yet safe", never as fine.
 *   - `download({ documentId, versionNo, sha256 })`  the review PDF of a version (CLEAN files only), checked by the service (a PDF, the SHA-256 when the browser can hash it) and only then handed to the browser as a DOWNLOAD under the app's own name.
 *     It is never shown inside the page, never opened by the app, never kept in storage or cache, and a file that arrives after the session changed or the screen went away is NOT saved.
 * A failure is worded in our own words and nothing is tried again by itself.
 * @param {{ reload: () => unknown }} options `reload` reads the document again (a file that is gone or not available changes it)
 */
export function useResearchFileTools({ reload }) {
  const [files, setFiles] = useState({}); // fileId -> the file as the server last said (memory only)
  const [fileError, setFileError] = useState(null); // { fileId, text }
  const [checking, setChecking] = useState(null);
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  const running = useRef(false);
  const mounted = useRef(true);
  const controller = useRef(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort(); // a read: stopping it changes nothing on the server
    };
  }, []);

  const current = (generation) => mounted.current && generationNow() === generation;

  const checkFile = useCallback(async (fileId) => {
    if (running.current) return;
    running.current = true;
    const generation = generationNow();
    const abort = new AbortController();
    controller.current = abort;
    setChecking(fileId);
    setFileError(null);
    try {
      const file = await getStaffResearchApi().getUpload({ fileId, signal: abort.signal });
      if (current(generation)) setFiles((now) => ({ ...now, [fileId]: file }));
    } catch (error) {
      if (!current(generation) || error?.code === 'REQUEST_ABORTED') return;
      setFileError({ fileId, text: error?.status === 404 ? 'Berkas itu tidak ditemukan, atau bukan unggahan Anda (server menjawab sama untuk keduanya).' : error?.status === 401 ? 'Sesi Anda berakhir. Masuk lagi.' : 'Status berkas tidak dapat dimuat. Coba lagi sebentar lagi.' });
    } finally {
      running.current = false;
      if (mounted.current && generationNow() === generation) setChecking(null);
    }
  }, []);

  const download = useCallback(async ({ documentId, versionNo, sha256 }) => {
    if (running.current) return;
    running.current = true;
    const generation = generationNow();
    const abort = new AbortController();
    controller.current = abort;
    setBusy(`${documentId}:${versionNo}`);
    setNotice(null);
    try {
      const file = await getStaffResearchApi().downloadReview({ documentId, versionNo, expectedSha256: sha256 ?? null, signal: abort.signal });
      if (!current(generation)) return; // not saved: it may be the previous session's file
      const saved = downloadBlob(file.blob, { filename: file.filename });
      if (current(generation)) setNotice({ tone: 'success', text: `PDF versi ${versionNo} disimpan sebagai ${saved.filename}. Berkas ini dari penulis: buka dengan hati-hati.` });
    } catch (error) {
      if (!current(generation) || error?.code === 'REQUEST_ABORTED') return;
      const words = describeDownloadError(error);
      setNotice({ tone: 'error', text: words.text });
      if (words.reload) reload();
    } finally {
      running.current = false;
      if (mounted.current && generationNow() === generation) setBusy(null);
    }
  }, [reload]);

  return { files, fileError, checking, busy, notice, checkFile, download, clearNotice: () => setNotice(null) };
}
