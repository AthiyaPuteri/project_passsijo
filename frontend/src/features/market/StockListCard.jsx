import { useRef } from 'react';
import { Button, EmptyState, ErrorState, LoadingState, MoneyText, Reveal, SearchBar, StatusBadge, Timestamp } from '../../components/index.js';
import { cx } from '../../utils/cx.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { Card } from './Card.jsx';
import { Missing } from './Missing.jsx';
import { MarketLink } from './MarketLink.jsx';
import { PriceChange } from './PriceChange.jsx';

const NUMBER = new Intl.NumberFormat('id-ID');

function Star({ watched }) {
  return (
    <>
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" className={cx('mx-auto', watched ? 'text-orange' : 'text-ink-3')}>
        <path
          d="M12 2.8l2.8 5.9 6.4.9-4.7 4.5 1.2 6.4L12 17.4l-5.7 3.1 1.2-6.4L2.8 9.6l6.4-.9z"
          fill={watched ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
      <span className="sr-only">{watched ? 'Ada di pantauan' : 'Tidak ada di pantauan'}</span>
    </>
  );
}

function PriceCell({ row, loading }) {
  if (row.last !== null) {
    return (
      <>
        <MoneyText value={row.last} symbol={false} className="font-bold" />
        {row.observedAt ? <span className="sr-only"> per <Timestamp value={row.observedAt} /></span> : null}
        {row.stale ? <span className="block text-caption font-normal text-warning">Data lama</span> : null}
      </>
    );
  }
  if (loading) return <><span aria-hidden="true" className="text-ink-3">…</span><span className="sr-only">Memuat harga</span></>;
  return <Missing />;
}

const dash = (value, render) => (value === null ? <Missing /> : render(value));

/**
 * "Daftar saham" card (FigCraft "Pasar"): the title, the two views, a filter box, the table of ONE page of instruments, and the page footer. It draws the
 * state of the read it is given (loading, failed, empty, or the page); what the contract does not give a row (change, high, low, volume, watch status) is "—"
 * with "Belum tersedia" for a screen reader, never a zero. What this batch does not do (searching, the "Pantauan saya" view, starring) is drawn and disabled, or said in
 * words: the contract has no search, so the box says so and filters nothing. A row opens its detail through the ticker link. Paging is the server's: the buttons ask the
 * caller for the previous or next page.
 *
 * @param {object} props
 * @param {{ status: 'loading' | 'error' | 'empty' | 'ready', reason?: 'catalog' | 'range', error?: any, retry?: () => void, retrying?: boolean, stale?: boolean,
 *   data: null | { rows: { id: number, symbol: string, name: string, last: string | null, observedAt?: string | null, stale?: boolean, previous: string | null, high: string | null, low: string | null, volumeLots: number | null, watched: boolean | null, suspended?: string | null }[],
 *   page: number, pageCount: number, total: number, from: number, to: number, quotes: { loading: boolean, failed: number, retry: () => void } } }} props.section
 * @param {number} props.page the page being shown or loading (1-based)
 * @param {(page: number) => void} props.onPageChange
 */
export function StockListCard({ section, page, onPageChange }) {
  const titleRef = useRef(null);
  const data = section.data;
  const go = (next) => {
    onPageChange(next);
    titleRef.current?.focus(); // the button that was pressed is about to be replaced by the loading state: keep the place
  };
  const pageCount = data ? data.pageCount : page;
  const busy = section.status === 'loading';

  return (
    <Card labelledBy="daftar-saham-title">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h2 id="daftar-saham-title" ref={titleRef} tabIndex={-1} className="text-section text-ink outline-none">Daftar saham</h2>
          <p className="mt-1 text-label text-ink-2">Harga sintetis terakhir tiap saham</p>
        </div>
        <div role="group" aria-label="Tampilan daftar" className="inline-flex rounded-pill bg-disabled">
          <span aria-current="true" className="inline-flex min-h-11 items-center rounded-pill bg-panel px-4 text-label font-bold text-ink shadow-card">Semua saham</span>
          <button type="button" disabled title="Tampilan pantauan belum tersedia" className="focus-ring min-h-11 cursor-not-allowed rounded-pill px-4 text-label text-ink-3">
            Pantauan saya
          </button>
        </div>
        <SearchBar
          value=""
          label="Cari saham"
          placeholder="Cari kode atau nama saham"
          hint="Pencarian saham belum tersedia."
          disabled
          className="md:w-[360px]"
        />
      </div>

      <Reveal status={section.status}>
        {section.status === 'loading' ? <LoadingState embedded label="Memuat daftar saham…" shape="table" rows={5} columns={6} className="mt-6 min-h-[360px]" /> : null}
        {section.status === 'error' ? (
          <ErrorState embedded className="mt-6 justify-center" title="Daftar saham tidak dapat dimuat" message={describeSectionError(section.error)} requestId={section.error?.requestId ?? null} onRetry={section.retry} retrying={section.retrying === true} />
        ) : null}
        {section.status === 'empty' && section.reason === 'catalog' ? <EmptyState embedded className="mt-6 justify-center" title="Belum ada saham yang dapat ditampilkan." description="Daftar saham simulasi masih kosong." /> : null}
        {section.status === 'empty' && section.reason === 'range' ? (
          <EmptyState embedded className="mt-6 justify-center" title="Halaman ini tidak berisi saham." description={`Daftar hanya sampai halaman ${pageCount}.`} action={<Button variant="secondary" onClick={() => go(1)}>Ke halaman pertama</Button>} />
        ) : null}

        {section.status === 'ready' ? (
          <>
            {section.stale ? <p role="status" className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">Pembaruan terakhir gagal. Daftar di bawah mungkin sudah tidak terbaru.</p> : null}
            <div role="region" aria-label="Tabel daftar saham, dapat digeser ke samping" tabIndex={0} className="focus-ring relative mt-6 overflow-x-auto rounded-sm">
              <table className="w-full min-w-[880px] border-collapse whitespace-nowrap text-body">
                <caption className="sr-only">Daftar saham simulasi dengan harga terakhir, perubahan, harga tertinggi dan terendah, dan volume</caption>
                <thead>
                  <tr className="bg-bg text-label text-ink-2">
                    <th scope="col" className="rounded-l-md px-4 py-3 text-left font-normal">Saham</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Harga terakhir</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Perubahan</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Tertinggi</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Terendah</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Volume (lot)</th>
                    <th scope="col" className="rounded-r-md px-4 py-3 text-center font-normal">Pantau</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.id} className="mo-tint border-b border-line last:border-b-0 hover:bg-primary-soft focus-within:bg-primary-soft">
                      <th scope="row" className="rounded-l-md px-4 py-3 text-left font-normal">
                        <MarketLink to={`/app/market/${row.id}`} className="mo-link focus-ring -mx-1 flex min-h-11 flex-col justify-center rounded-sm px-1 text-ink no-underline">
                          <span className="block"><span className="mo-link-text">{row.symbol}</span></span>
                          <span className="block text-label text-ink-2">{row.name}</span>
                        </MarketLink>
                        {row.suspended ? <StatusBadge tone="menunggu" className="mt-1 text-label">{row.suspended}</StatusBadge> : null}
                      </th>
                      <td className="px-4 py-3 text-right font-bold text-ink"><PriceCell row={row} loading={data.quotes.loading} /></td>
                      <td className="px-4 py-3 text-right"><PriceChange last={row.last} previous={row.previous} /></td>
                      <td className="px-4 py-3 text-right text-ink-2">{dash(row.high, (value) => <MoneyText value={value} symbol={false} />)}</td>
                      <td className="px-4 py-3 text-right text-ink-2">{dash(row.low, (value) => <MoneyText value={value} symbol={false} />)}</td>
                      <td className="px-4 py-3 text-right text-ink-2">{dash(row.volumeLots, (value) => NUMBER.format(value))}</td>
                      <td className="rounded-r-md px-4 py-3 text-center">{row.watched === null ? <Missing /> : <Star watched={row.watched} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.quotes.loading && data.quotes.failed > 0 ? (
              <div role="status" className="mt-4 flex flex-wrap items-center gap-3 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">
                <span>Harga {data.quotes.failed === data.rows.length ? 'semua saham' : `${data.quotes.failed} saham`} di halaman ini belum dapat dimuat.</span>
                <Button variant="secondary" onClick={data.quotes.retry}>Coba lagi</Button>
              </div>
            ) : null}
          </>
        ) : null}
      </Reveal>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <p role="status" className="text-label text-ink-2">
          {section.status === 'ready' ? `Menampilkan ${data.from}–${data.to} dari ${data.total} saham, halaman ${data.page} dari ${data.pageCount}` : busy ? `Memuat halaman ${page}…` : ''}
        </p>
        <div className="flex flex-wrap gap-3" role="group" aria-label="Halaman daftar">
          <Button variant="secondary" disabled={section.status !== 'ready' || data.page <= 1} onClick={() => go(data.page - 1)}>Sebelumnya</Button>
          <Button variant="secondary" disabled={section.status !== 'ready' || data.page >= data.pageCount} onClick={() => go(data.page + 1)}>Berikutnya</Button>
        </div>
      </div>
    </Card>
  );
}
