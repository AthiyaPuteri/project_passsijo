import { useRef } from 'react';
import { Button, EmptyState, ErrorState, LoadingState } from '../../components/index.js';
import { ResearchCard } from './ResearchCard.jsx';
import { ResearchFilters } from './ResearchFilters.jsx';
import { ResearchPanel } from './ResearchPanel.jsx';

const EMPTY = {
  none: { title: 'Belum ada riset yang terbit.', description: 'Riset yang sudah terbit dan boleh Anda baca akan muncul di sini.' },
  filtered: { title: 'Tidak ada riset yang cocok dengan saringan ini.', description: 'Ubah atau atur ulang saringan untuk melihat riset lain.' },
};

/**
 * The list "Riset terbaru" (FigCraft s25): the filters, ONE page of documents with the server's total, "Muat ulang daftar" and the paging. It draws the state of the read it is given and fetches nothing. The count is the server's `total` (never the
 * length of the page); the order is the server's (newest publication first). Nothing is sorted or searched here.
 *
 * @param {object} props
 * @param {object} props.list from useResearchList
 * @param {{ documentType: string | null, symbol: string | null, invalid: string[] }} props.filters
 */
export function ResearchList({ list, filters, onApplyFilters, onResetFilters, onPageChange }) {
  const titleRef = useRef(null);
  const data = list.data;
  const go = (next) => {
    onPageChange(next);
    titleRef.current?.focus();
  };

  return (
    <ResearchPanel labelledBy="riset-terbaru-title">
      <h2 id="riset-terbaru-title" ref={titleRef} tabIndex={-1} className="text-section font-bold text-ink">Riset terbaru</h2>
      <p className="mt-1 text-label text-ink-2">Hanya versi yang sudah terbit yang tampil.</p>
      <div className="mt-5"><ResearchFilters key={`${filters.documentType}|${filters.symbol}`} documentType={filters.documentType} symbol={filters.symbol} invalid={filters.invalid} onApply={onApplyFilters} onReset={onResetFilters} /></div>
      {list.status === 'ready' || list.status === 'empty' ? <div className="mt-4"><Button variant="secondary" onClick={list.retry} loading={list.retrying} loadingLabel="Memuat ulang…">Muat ulang daftar</Button></div> : null}

      {list.status === 'loading' ? <LoadingState embedded label="Memuat riset…" shape="text" rows={4} className="mt-6 min-h-[200px]" /> : null}
      {list.status === 'error' ? <ErrorState embedded className="mt-6" title="Riset tidak dapat dimuat" message={list.errorMessage} requestId={list.error?.requestId ?? null} onRetry={list.retry} retrying={list.retrying} /> : null}
      {list.status === 'empty' && list.reason !== 'range' ? <EmptyState embedded className="mt-6" title={EMPTY[list.reason].title} description={EMPTY[list.reason].description} action={list.reason === 'filtered' ? <Button variant="secondary" onClick={onResetFilters}>Atur ulang saringan</Button> : null} /> : null}
      {list.status === 'empty' && list.reason === 'range' ? <EmptyState embedded className="mt-6" title="Halaman ini tidak berisi riset." description={`Daftar hanya sampai halaman ${data.pageCount}.`} action={<Button variant="secondary" onClick={() => go(1)}>Ke halaman pertama</Button>} /> : null}

      {list.status === 'ready' ? (
        <>
          {list.stale ? <p role="status" className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">Pembaruan terakhir gagal. Daftar di bawah mungkin sudah tidak terbaru.</p> : null}
          <ul aria-label={`Riset, halaman ${data.page} dari ${data.pageCount}`} className="mt-4 divide-y divide-line">
            {data.rows.map((item) => <ResearchCard key={item.id} item={item} />)}
          </ul>
        </>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <p role="status" className="text-label text-ink-2">{list.status === 'ready' ? `Menampilkan ${data.from}–${data.to} dari ${data.total} riset, halaman ${data.page} dari ${data.pageCount}` : list.status === 'loading' ? 'Memuat…' : ''}</p>
        {list.status === 'ready' || list.status === 'empty' ? (
          <div className="flex flex-wrap gap-3" role="group" aria-label="Halaman riset">
            <Button variant="secondary" disabled={list.status !== 'ready' || data.page <= 1} onClick={() => go(data.page - 1)}>Sebelumnya</Button>
            <Button variant="secondary" disabled={list.status !== 'ready' || data.page >= data.pageCount} onClick={() => go(data.page + 1)}>Berikutnya</Button>
          </div>
        ) : null}
      </div>
    </ResearchPanel>
  );
}
