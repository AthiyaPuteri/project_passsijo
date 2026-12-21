import { Button, InlineNotice } from '../../components/index.js';

const STATUS_WORDS = Object.freeze({ CLEAN: 'Lolos pemindaian', PENDING: 'Menunggu pemindaian', BLOCKED: 'Diblokir (ancaman ditemukan)', FAILED: 'Pemindaian gagal' });
const TYPE_WORDS = Object.freeze({ 'image/png': 'Gambar PNG', 'image/jpeg': 'Gambar JPEG', 'image/webp': 'Gambar WebP', 'application/pdf': 'Dokumen PDF' });
const size = (bytes) => (bytes === null ? 'ukuran tidak diketahui' : bytes < 1024 ? `${bytes} byte` : `${Math.round(bytes / 1024)} KB`);

/**
 * The attachments of one revision with their scan status. Only a file that passed the scan (CLEAN, and still stored) has a button, and the button SAVES it as a download: nothing is ever shown inside the page or opened by the app, because it is
 * a file from a user. Any other status is told in words and has no button. An unknown status or type is shown as it is, without a button.
 * @param {{ attachments: object[], download: { busy: number | null, notice: { tone: string, text: string } | null, download: (id: number) => void, clearNotice: () => void } }} props
 */
export function AttachmentList({ attachments, download }) {
  return (
    <section aria-labelledby="mod-attachments" className="flex min-w-0 flex-col gap-3">
      <h2 id="mod-attachments" className="text-section font-bold text-ink">Lampiran ({attachments.length})</h2>
      {attachments.length === 0 ? <p className="text-body text-ink-2">Revisi ini tidak memiliki lampiran.</p> : null}
      {download.notice ? <InlineNotice tone={download.notice.tone === 'success' ? 'success' : 'error'} onDismiss={download.clearNotice}>{download.notice.text}</InlineNotice> : null}
      <ul className="flex flex-col gap-3">
        {attachments.map((attachment) => {
          const downloadable = attachment.status === 'CLEAN' && attachment.fileId !== null;
          return (
            <li key={attachment.attachmentId} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-panel p-4">
              <div className="min-w-0">
                <p className="break-words text-label font-bold text-ink">Lampiran #{attachment.attachmentId} · {TYPE_WORDS[attachment.type] ?? attachment.type}</p>
                <p className="break-words text-caption text-ink-2">{STATUS_WORDS[attachment.status] ?? `Status tidak dikenal (${attachment.status})`} · {size(attachment.sizeBytes)}</p>
                {!downloadable ? <p className="text-caption text-ink-2">Tidak dapat diunduh.</p> : null}
              </div>
              {downloadable ? <Button variant="secondary" onClick={() => download.download(attachment.attachmentId)} loading={download.busy === attachment.attachmentId} loadingLabel="Mengunduh…" disabled={download.busy !== null}>Unduh lampiran #{attachment.attachmentId}</Button> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
