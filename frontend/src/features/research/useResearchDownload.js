import { useCallback, useEffect, useRef, useState } from 'react';
import { downloadFromResult } from '../../services/download.js';
import { getResearchApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeResearchDownloadError } from './researchModel.js';

const generationNow = () => useAuthStore.getState().generation;

/**
 * The PDF download of ONE research version at a time (Batch 20b). The customer pressed "Unduh PDF": the file is fetched by the two ids through the authenticated read transport (GET .../download, as a Blob; the token never leaves the transport,
 * there is no URL with a token), checked by the service (a PDF with the right type, not empty, the SHA-256 of the version when the browser can hash it), and only then handed to the browser under a safe name (services/download.js: the name from
 * Content-Disposition is sanitized, "BIONS-riset-{id}-v{n}.pdf" is the fallback). Nothing is kept: no storage, no cache.
 *
 * Rules: one download at a time (a second press is ignored); a download that finishes after the session changed or the screen went away is NOT saved; it is NEVER tried again by itself, and a failure of authorisation is not turned into a second try;
 * the notice says what happened in words (the server's own text is never shown); a "not found" or "not available" asks the page to read the document again.
 *
 * @param {{ reload: () => unknown }} options `reload` reads the document again
 */
export function useResearchDownload({ reload }) {
  const api = getResearchApi();
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  const running = useRef(false);
  const mounted = useRef(true);
  const controller = useRef(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort(); // a download is a read: stopping it changes nothing on the server
    };
  }, []);

  const download = useCallback(async ({ documentId, versionNo, sha256, title }) => {
    if (running.current) return;
    running.current = true;
    const generation = generationNow();
    const abort = new AbortController();
    controller.current = abort;
    setBusy(`${documentId}:${versionNo}`);
    setNotice(null);
    const current = () => mounted.current && generationNow() === generation;
    try {
      const result = await api.downloadVersion({ documentId, versionNo, expectedSha256: sha256, signal: abort.signal });
      if (!current()) return; // not saved: it may be the previous session's document
      const saved = downloadFromResult(result, `BIONS-riset-${documentId}-v${versionNo}.pdf`);
      if (current()) setNotice({ tone: 'success', text: `${title}, versi ${versionNo}, disimpan sebagai ${saved.filename}.` });
    } catch (error) {
      if (!current() || error?.code === 'REQUEST_ABORTED') return;
      const words = describeResearchDownloadError(error);
      setNotice({ tone: 'error', text: words.text });
      if (words.reload) reload();
    } finally {
      running.current = false;
      if (mounted.current && generationNow() === generation) setBusy(null);
    }
  }, [api, reload]);

  return { busy, notice, download, clearNotice: () => setNotice(null) };
}
