import { useRef } from 'react';
import { Button, EmptyState, ErrorState, LoadingState } from '../../components/index.js';
import { SupportCard } from './SupportCard.jsx';
import { SupportCaseRow } from './SupportCaseRow.jsx';

/**
 * "Pertanyaan saya" (FigCraft s45, left card). FigCraft draws only the EMPTY list ("Belum ada pertanyaan"); the loading, error and populated states and the paging are DERIVED from the existing states of the design
 * system (Batch 19b). It draws the state of the read it is given and fetches nothing: the only buttons are "Coba lagi" and the two page buttons, and they only call callbacks. The count is the server's `total`
 * (never the length of the page). Nothing is sorted or filtered here: the order is the server's (newest first).
 *
 * @param {object} props
 * @param {object} props.list from useSupportCases: status ('loading' | 'error' | 'empty' | 'ready'), reason, data, stale, error, retry
 * @param {(page: number) => void} props.onPageChange
 */
export function SupportCaseList({ list, onPageChange }) {
  const titleRef = useRef(null);
  const data = list.data;
  const go = (next) => {
    onPageChange(next);
    titleRef.current?.focus();
  };

  return (
    <SupportCard labelledBy="pertanyaan-saya-title">
      <h2 id="pertanyaan-saya-title" ref={titleRef} tabIndex={-1} className="text-section font-bold text-ink">Pertanyaan saya</h2>
      <p className="mt-1 text-label text-ink-2">Pertanyaan yang Anda kirim dan balasannya muncul di sini.</p>
      {list.status === 'ready' || list.status === 'empty' ? <div className="mt-3"><Button variant="secondary" onClick={list.retry} loading={list.retrying} loadingLabel="Memuat ulang…">Muat ulang daftar</Button></div> : null}

      {list.status === 'loading' ? <LoadingState embedded label="Memuat pertanyaan…" shape="text" rows={4} className="mt-6 min-h-[200px]" /> : null}
      {list.status === 'error' ? (
        <ErrorState embedded className="mt-6" title="Pertanyaan tidak dapat dimuat" message={list.errorMessage} requestId={list.error?.requestId ?? null} onRetry={list.retry} retrying={list.retrying} />
      ) : null}
      {list.status === 'empty' && list.reason === 'none' ? (
        <EmptyState embedded className="mt-6" title="Belum ada pertanyaan" description="Pertanyaan yang Anda kirim akan muncul di halaman ini bersama balasan tim BIONS." />
      ) : null}
      {list.status === 'empty' && list.reason === 'range' ? (
        <EmptyState embedded className="mt-6" title="Halaman ini tidak berisi pertanyaan." description={`Daftar hanya sampai halaman ${data.pageCount}.`} action={<Button variant="secondary" onClick={() => go(1)}>Ke halaman pertama</Button>} />
      ) : null}

      {list.status === 'ready' ? (
        <>
          {list.stale ? <p role="status" className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">Pembaruan terakhir gagal. Daftar di bawah mungkin sudah tidak terbaru.</p> : null}
          <ul aria-label={`Pertanyaan saya, halaman ${data.page} dari ${data.pageCount}`} className="mt-4 divide-y divide-line">
            {data.rows.map((item) => <SupportCaseRow key={item.id} item={item} />)}
          </ul>
        </>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <p role="status" className="text-label text-ink-2">
          {list.status === 'ready' ? `Menampilkan ${data.from}–${data.to} dari ${data.total} pertanyaan, halaman ${data.page} dari ${data.pageCount}` : list.status === 'loading' ? 'Memuat…' : ''}
        </p>
        {list.status === 'ready' || list.status === 'empty' ? (
          <div className="flex flex-wrap gap-3" role="group" aria-label="Halaman pertanyaan">
            <Button variant="secondary" disabled={list.status !== 'ready' || data.page <= 1} onClick={() => go(data.page - 1)}>Sebelumnya</Button>
            <Button variant="secondary" disabled={list.status !== 'ready' || data.page >= data.pageCount} onClick={() => go(data.page + 1)}>Berikutnya</Button>
          </div>
        ) : null}
      </div>
    </SupportCard>
  );
}
