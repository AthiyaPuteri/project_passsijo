import { Button, InlineNotice } from '../../components/index.js';
import { ResearchPanel } from './ResearchPanel.jsx';

/**
 * "Lampiran" (FigCraft s26): the PDF of the version on screen. The button exists only when the server says the file is available (`file.available`: it passed the scan); otherwise the panel says that the PDF is not available yet and offers nothing to press.
 * It only calls `onDownload`; the fetch, the checks and the saving are the hook's (useResearchDownload). While one download runs the button waits (aria-busy), so a second press sends nothing. The result is said in words (role=status or alert).
 *
 * @param {{ document: { id: number, title: string }, version: { versionNo: number, sha256: string | null, fileAvailable: boolean, fileSize: string | null }, busy: string | null, notice: null | { tone: string, text: string }, onDownload: Function, onDismiss: () => void }} props
 */
export function ResearchDownload({ document, version, busy, notice, onDownload, onDismiss }) {
  const key = `${document.id}:${version.versionNo}`;
  const running = busy === key;
  return (
    <ResearchPanel labelledBy="lampiran-title">
      <h2 id="lampiran-title" className="text-section font-bold text-ink">Lampiran</h2>
      <p className="mt-2 text-body text-ink-2">Isi riset dibaca lewat PDF ini. Aplikasi hanya menampilkan data yang diberikan server: judul, penerbit, penulis, versi, dan lampirannya.</p>
      {version.fileAvailable ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-bg px-4 py-3">
          <div className="min-w-0">
            <p className="text-body text-ink [overflow-wrap:anywhere]">PDF versi {version.versionNo}</p>
            <p className="text-caption text-ink-2">PDF, lolos pemeriksaan file{version.fileSize ? `, ${version.fileSize}` : ''}</p>
          </div>
          <Button variant="secondary" disabled={busy !== null && !running} loading={running} loadingLabel="Mengunduh…" onClick={() => onDownload({ documentId: document.id, versionNo: version.versionNo, sha256: version.sha256, title: document.title })}>Unduh PDF</Button>
        </div>
      ) : (
        <p role="status" className="mt-4 rounded-md bg-disabled px-4 py-3 text-label text-ink">PDF untuk versi ini belum tersedia. Coba lagi nanti.</p>
      )}
      {notice ? <div className="mt-4"><InlineNotice tone={notice.tone} onDismiss={onDismiss}>{notice.text}</InlineNotice></div> : null}
    </ResearchPanel>
  );
}
