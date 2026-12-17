import { useRef } from 'react';
import { Button, EmptyState, ErrorState, LoadingState, StatusBadge } from '../../components/index.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { Card } from './Card.jsx';
import { DOCUMENT_TABS } from './documentModel.js';

const EMPTY = {
  none: { title: 'Belum ada dokumen.', description: 'Konfirmasi transaksi dan laporan bulanan tampil di sini setelah dibuat.' },
  filtered: { title: 'Tidak ada dokumen untuk jenis ini.', description: 'Pilih jenis lain, atau tampilkan semua dokumen.' },
  noAccount: { title: 'Belum ada akun simulasi.', description: 'Dokumen tampil setelah ada akun simulasi.' },
};

/**
 * The "Dokumen" card (FigCraft s24): the type tabs (Semua, Konfirmasi transaksi, Laporan bulanan), the note that every PDF page says SIMULASI, and the table of ONE page of documents with
 * Dokumen / Run / Dibuat / Status / Aksi. It draws the state of the read it is given and fetches nothing: "Unduh PDF" only calls `onDownload` for a row that is ready (status GENERATED); a
 * document that is being made or that failed says so and has no button. FigCraft also draws a row "Tersedia 1 Jan 2027" for a month that has not ended: the contract lists no such document, so
 * none is drawn (and nothing is invented). Paging is the server's.
 *
 * @param {object} props
 * @param {{ status: 'loading' | 'error' | 'empty' | 'ready', reason?: 'none' | 'filtered' | 'range' | 'noAccount', error?: any, errorMessage?: string, retry?: () => void, retrying?: boolean, stale?: boolean,
 *   data: null | { rows: object[], page: number, pageCount: number, total: number, from: number, to: number } }} props.section
 * @param {number} props.page
 * @param {string | null} props.type the type filter (null = all)
 * @param {number | null} props.busyId the document being downloaded
 * @param {(page: number) => void} props.onPageChange
 * @param {(type: string | null) => void} props.onTypeChange
 * @param {(row: object) => void} props.onDownload
 */
export function DocumentListCard({ section, page, type, busyId, onPageChange, onTypeChange, onDownload }) {
  const titleRef = useRef(null);
  const data = section.data;
  const go = (next) => {
    onPageChange(next);
    titleRef.current?.focus();
  };
  const busy = section.status === 'loading';

  return (
    <Card labelledBy="daftar-dokumen-title">
      <h2 id="daftar-dokumen-title" ref={titleRef} tabIndex={-1} className="sr-only">Daftar dokumen</h2>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div role="group" aria-label="Jenis dokumen" className="inline-flex max-w-full flex-wrap rounded-pill bg-disabled">
          {DOCUMENT_TABS.map((tab) => (tab.type === type ? (
            <span key={tab.label} aria-current="true" className="inline-flex min-h-11 items-center rounded-pill bg-panel px-3 text-label font-bold text-ink shadow-card sm:px-4">{tab.label}</span>
          ) : (
            <button key={tab.label} type="button" onClick={() => onTypeChange(tab.type)} className="focus-ring min-h-11 rounded-pill px-3 text-label text-ink sm:px-4">{tab.label}</button>
          )))}
        </div>
        <p className="text-label text-ink-2">Setiap halaman PDF bertanda SIMULASI.</p>
      </div>

      {section.status === 'loading' ? <LoadingState embedded label="Memuat dokumen…" className="mt-6 min-h-[240px]" /> : null}
      {section.status === 'error' ? (
        <ErrorState embedded className="mt-6" title="Dokumen tidak dapat dimuat" message={section.errorMessage ?? describeSectionError(section.error)} requestId={section.error?.requestId ?? null} onRetry={section.retry} retrying={section.retrying === true} />
      ) : null}
      {section.status === 'empty' && section.reason !== 'range' ? (
        <EmptyState embedded className="mt-6" title={EMPTY[section.reason].title} description={EMPTY[section.reason].description}
          action={section.reason === 'filtered' ? <Button variant="secondary" onClick={() => onTypeChange(null)}>Tampilkan semua dokumen</Button> : null} />
      ) : null}
      {section.status === 'empty' && section.reason === 'range' ? (
        <EmptyState embedded className="mt-6" title="Halaman ini tidak berisi dokumen." description={`Daftar hanya sampai halaman ${data?.pageCount ?? 1}.`} action={<Button variant="secondary" onClick={() => go(1)}>Ke halaman pertama</Button>} />
      ) : null}

      {section.status === 'ready' ? (
        <>
          {section.stale ? <p role="status" className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">Pembaruan terakhir gagal. Daftar di bawah mungkin sudah tidak terbaru.</p> : null}
          <div role="region" aria-label="Tabel dokumen, dapat digeser ke samping" tabIndex={0} className="focus-ring relative mt-6 overflow-x-auto rounded-sm">
            <table className="w-full min-w-[720px] border-collapse text-body">
              <caption className="sr-only">Dokumen dengan jenis, run, tanggal dibuat, status, dan aksi unduh</caption>
              <thead>
                <tr className="bg-bg text-label text-ink-2">
                  <th scope="col" className="rounded-l-md px-4 py-3 text-left font-normal">Dokumen</th>
                  <th scope="col" className="px-4 py-3 text-left font-normal">Run</th>
                  <th scope="col" className="px-4 py-3 text-left font-normal">Dibuat</th>
                  <th scope="col" className="px-4 py-3 text-left font-normal">Status</th>
                  <th scope="col" className="rounded-r-md px-4 py-3 text-right font-normal">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id} className="border-b border-line align-middle last:border-b-0">
                    <th scope="row" className="px-4 py-4 text-left font-normal">
                      <span className="block text-ink">{row.title}</span>
                      {row.subtitle ? <span className="block text-label text-ink-2">{row.subtitle}</span> : null}
                    </th>
                    <td className="whitespace-nowrap px-4 py-4 text-ink-2">{row.run}</td>
                    <td className="whitespace-nowrap px-4 py-4 text-ink-2">{row.created === null ? <span><span aria-hidden="true">—</span><span className="sr-only">Belum tersedia</span></span> : <time dateTime={row.createdInstant}>{row.created}</time>}</td>
                    <td className="px-4 py-4"><StatusBadge tone={row.status.tone} className="whitespace-nowrap text-label">{row.status.label}</StatusBadge></td>
                    <td className="px-4 py-3 text-right">
                      {row.canDownload ? (
                        <Button variant="link" className="min-h-11 whitespace-nowrap" disabled={busyId !== null && busyId !== row.id} loading={busyId === row.id} loadingLabel="Mengunduh…" onClick={() => onDownload(row)} aria-label={`Unduh PDF ${row.title}${row.subtitle ? `, ${row.subtitle}` : ''}, ${row.run}`}>
                          Unduh PDF
                        </Button>
                      ) : <span className="text-label text-ink-2">{row.note}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <p role="status" className="text-label text-ink-2">
          {section.status === 'ready' ? `Menampilkan ${data.from}–${data.to} dari ${data.total} dokumen, halaman ${data.page} dari ${data.pageCount}` : busy ? `Memuat halaman ${page}…` : ''}
        </p>
        <div className="flex flex-wrap gap-3" role="group" aria-label="Halaman daftar dokumen">
          <Button variant="secondary" disabled={section.status !== 'ready' || data.page <= 1} onClick={() => go(data.page - 1)}>Sebelumnya</Button>
          <Button variant="secondary" disabled={section.status !== 'ready' || data.page >= data.pageCount} onClick={() => go(data.page + 1)}>Berikutnya</Button>
        </div>
      </div>
    </Card>
  );
}
