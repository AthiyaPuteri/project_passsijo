import { EmptyState, ErrorState, LoadingState, Reveal, StaleNotice } from '../../components/index.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { OrderDetailPage } from './OrderDetailPage.jsx';
import { OrderLink } from './OrderLink.jsx';

const BACK = <OrderLink to="/app/orders">Kembali ke daftar order</OrderLink>;
const UNAVAILABLE = { noAccount: 'Belum ada akun simulasi, jadi order belum dapat ditampilkan.', noRun: 'Belum ada run simulasi aktif, jadi order belum dapat ditampilkan.' };

/**
 * The order detail by the state of its read (Batch 11b): loading (a heading and a loading state: nothing of another order), failed (a safe sentence and a retry), not found (an order that does
 * not exist, or that belongs to another account or run: the same words, nothing of it shown), no account or run to read for, or the order. It draws what it is given and fetches nothing.
 *
 * @param {{ section: { status: 'loading' | 'error' | 'notFound' | 'unavailable' | 'ready', reason?: string, error?: any, retry?: () => void, retrying?: boolean, stale?: boolean, refresh?: () => void, data?: { order: object, funds?: object | null, fills?: object[] | null, events?: object[] | null } } }} props
 */
export function OrderDetailScreen({ section }) {
  return <Reveal status={section.status}><ScreenBody section={section} /></Reveal>;
}

function ScreenBody({ section }) {
  if (section.status === 'ready') {
    return (
      <div className="flex flex-col gap-6">
        {/* The last update failed: the order below is the last one that was read (the same order, account and run), and it may be out of date. Nothing was changed by guessing. */}
        {section.stale ? <StaleNotice message="Pembaruan status order terakhir gagal. Status di bawah mungkin sudah tidak terbaru." onRefresh={section.refresh} /> : null}
        <OrderDetailPage order={section.data.order} summary={null} funds={section.data.funds ?? null} fills={section.data.fills ?? null} events={section.data.events ?? null} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-page font-bold text-ink">{section.status === 'notFound' ? 'Order tidak ditemukan' : 'Detail order'}</h1>
      {section.status === 'loading' ? <LoadingState label="Memuat detail order…" shape="figure" rows={6} /> : null}
      {section.status === 'error' ? (
        <>
          <ErrorState title="Detail order tidak dapat dimuat" message={describeSectionError(section.error)} requestId={section.error?.requestId ?? null} onRetry={section.retry} retrying={section.retrying === true} />
          <div>{BACK}</div>
        </>
      ) : null}
      {section.status === 'notFound' ? <EmptyState title="Order ini tidak ada pada akun dan run yang ditampilkan." description="Periksa kembali alamatnya, atau pilih order dari daftar." action={BACK} /> : null}
      {section.status === 'unavailable' ? <EmptyState title={UNAVAILABLE[section.reason]} action={BACK} /> : null}
    </div>
  );
}
