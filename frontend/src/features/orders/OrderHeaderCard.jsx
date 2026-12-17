import { StatusBadge, Timestamp } from '../../components/index.js';
import { formatOrderNumber, formatQuantity, remainingQuantity } from './orderFormat.js';
import { describeOrderStatus } from './orderStatus.js';

const SIDES = { BUY: 'Beli', SELL: 'Jual' };

/**
 * Identity of the order (FigCraft "Detail order"): "Beli DEMO-A" with its status, when it was sent and until when it holds, and the place of "Batalkan sisa". Cancelling is Batch 15: the
 * button is drawn, disabled and explained, and nothing is sent. When the server reports another status or more shares filled, the figures change at once and ONE mark beside the status fades (motion guide P05). It only appears for an order that may still be open; a finished order has none (as in the prototype).
 *
 * @param {{ order: object }} props see OrderDetailPage
 */
export function OrderHeaderCard({ order }) {
  const status = describeOrderStatus(order.status);
  const remaining = remainingQuantity(order.filledQuantity, order.quantity);
  const left = remaining === null ? null : formatQuantity(remaining, order.lotSize);
  const filled = order.filledQuantity > 0 ? formatQuantity(order.filledQuantity, order.lotSize) : null;
  const number = formatOrderNumber(order.id);
  const canCancel = status.open && remaining !== null && remaining > 0;

  return (
    <section aria-labelledby="order-identitas" className="min-w-0 rounded-card bg-panel p-5 sm:px-8 sm:py-7">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 id="order-identitas" className="text-page font-bold text-ink">{SIDES[order.side] ?? order.side} {order.symbol}</h2>
            <StatusBadge key={order.id} tone={status.tone} changeValue={`${order.status}:${order.filledQuantity}`} className="text-label">{status.label}</StatusBadge>
          </div>
          <p className="mt-2 text-label text-ink-2">
            Order {number}, dikirim {order.submittedAt ? <Timestamp value={order.submittedAt} /> : 'Belum tersedia'}.
            {order.expiresAt ? <> Berlaku sampai <Timestamp value={order.expiresAt} />.</> : null}
          </p>
          {status.unsure && status.known ? <p role="note" className="mt-2 text-label text-warning">Hasil order ini belum pasti. Order tidak dianggap berhasil atau gagal.</p> : null}
          {!status.known ? <p role="note" className="mt-2 text-label text-ink-2">Status order ini belum dikenali. Order tidak dianggap berhasil atau gagal.</p> : null}
        </div>
        {canCancel ? (
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <button type="button" disabled aria-describedby="batalkan-catatan" className="focus-ring inline-flex min-h-11 cursor-not-allowed items-center rounded-pill border border-line px-6 text-body font-bold text-ink-3">
              Batalkan sisa {left}
            </button>
            <p id="batalkan-catatan" className="text-label text-ink-2 sm:text-right">
              Pembatalan order belum tersedia.{filled ? ` ${filled} yang sudah terisi tidak ikut dibatalkan.` : ''}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
