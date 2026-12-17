import { StatusBadge, Timestamp } from '../../components/index.js';
import { formatIDR } from '../../utils/money.js';
import { describeOrderStatus } from '../orders/orderStatus.js';
import { DashboardLink } from './DashboardLink.jsx';
import { Panel, PanelHeader } from './Panel.jsx';
import { SectionView } from './SectionView.jsx';

const SIDES = { BUY: 'Beli', SELL: 'Jual' };
/**
 * "Order terbaru" card (FigCraft Beranda, right column), from GET /orders (newest first). Rows are information only: the prototype links
 * only "Semua order". An unknown status is shown as unknown, never as a success; a time the order does not have is "Belum tersedia".
 *
 * @param {{ section: object }} props
 */
export function RecentOrdersCard({ section }) {
  return (
    <Panel labelledBy="order-title" busy={section.status === 'loading'}>
      <PanelHeader id="order-title" title="Order terbaru" action={<DashboardLink to="/app/orders">Semua order</DashboardLink>} />
      <SectionView section={section} loadingLabel="Memuat order…" emptyTitle="Belum ada order pada simulasi ini." placeholderClass="min-h-[260px]" skeleton={{ shape: 'text', rows: 4 }}>
        {(orders) => (
          <ul className="mt-4">
            {orders.map((order) => {
              const status = describeOrderStatus(order.status); // the one place that words an order status (features/orders/orderStatus.js)
              const size = order.lots === null ? `${order.quantity.toLocaleString('id-ID')} lembar` : `${order.lots} lot`;
              return (
                <li key={order.id} className="flex items-start justify-between gap-3 border-b border-line py-3 last:border-b-0">
                  <div className="min-w-0">
                    <p className="text-body text-ink">{SIDES[order.side] ?? order.side} {order.ticker}</p>
                    <p className="mt-0.5 text-label text-ink-2">{size}, limit {formatIDR(order.limitPrice, { symbol: false })}</p>
                    <p className="mt-0.5 text-label text-ink-2"><Timestamp value={order.placedAt} /></p>
                  </div>
                  <StatusBadge tone={status.tone} changeValue={order.status} className="shrink-0 text-label">{status.label}</StatusBadge>
                </li>
              );
            })}
          </ul>
        )}
      </SectionView>
    </Panel>
  );
}
