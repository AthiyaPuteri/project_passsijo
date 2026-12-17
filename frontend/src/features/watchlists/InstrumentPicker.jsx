import { useId } from 'react';
import { Button, ErrorState, LoadingState } from '../../components/index.js';

/**
 * The picker behind "Tambah saham" (Batch 17b; FigCraft "Kelola pantauan" draws only the button, so this panel has NO FigCraft reference: it is built from the design system). It lists the
 * instruments of ONE page of GET /instruments, with "Tambah" for the ones that are not on this list and "Sudah ada" for the ones that are. The contract has no search parameter, so there
 * is no search box: the list pages. It draws what it is given and fetches nothing; "Tambah" only calls `onAdd`.
 *
 * @param {object} props
 * @param {{ status: 'loading' | 'error' | 'ready', listName: string, page: number, pageCount?: number, total?: number, errorMessage?: string, retry?: () => void, retrying?: boolean,
 *   rows?: { id: number, symbol: string, name: string, note: string | null, listed: boolean }[] }} props.picker
 * @param {boolean} props.busy a write is running: every "Tambah" waits
 * @param {(instrument: { id: number, symbol: string }) => void} props.onAdd
 * @param {(page: number) => void} props.onPage
 * @param {() => void} props.onClose
 * @param {string} props.id the id the opening button points to
 */
export function InstrumentPicker({ picker, busy, onAdd, onPage, onClose, id }) {
  const titleId = useId();
  return (
    <section id={id} aria-labelledby={titleId} className="mt-6 rounded-md border border-line p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={titleId} className="text-sub font-bold text-ink">Pilih saham untuk {picker.listName}</h3>
        <Button variant="secondary" onClick={onClose}>Selesai</Button>
      </div>
      <p className="mt-1 text-label text-ink-2">Pencarian belum tersedia; daftar saham dibuka per halaman.</p>

      {picker.status === 'loading' ? <LoadingState embedded label="Memuat daftar saham…" className="mt-4 min-h-[160px]" /> : null}
      {picker.status === 'error' ? <ErrorState embedded className="mt-4" title="Daftar saham tidak dapat dimuat" message={picker.errorMessage} onRetry={picker.retry} retrying={picker.retrying === true} /> : null}
      {picker.status === 'ready' ? (
        <>
          <ul aria-label={`Saham yang dapat ditambahkan, halaman ${picker.page} dari ${picker.pageCount}`} className="mt-4 divide-y divide-line">
            {picker.rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
                <span className="min-w-0">
                  <span className="font-bold text-ink">{row.symbol}</span>
                  <span className="ml-2 text-label text-ink-2">{row.name}</span>
                  {row.note ? <span className="ml-2 text-caption text-ink-2">{row.note}</span> : null}
                </span>
                {row.listed ? (
                  <span className="text-label text-ink-2">Sudah ada</span>
                ) : (
                  <Button variant="secondary" disabled={busy} onClick={() => onAdd({ id: row.id, symbol: row.symbol })} aria-label={`Tambah ${row.symbol} ke ${picker.listName}`}>Tambah</Button>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-label text-ink-2">Halaman {picker.page} dari {picker.pageCount}, {picker.total} saham</p>
            <div className="flex flex-wrap gap-3" role="group" aria-label="Halaman daftar saham">
              <Button variant="secondary" disabled={picker.page <= 1} onClick={() => onPage(picker.page - 1)}>Sebelumnya</Button>
              <Button variant="secondary" disabled={picker.page >= picker.pageCount} onClick={() => onPage(picker.page + 1)}>Berikutnya</Button>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
