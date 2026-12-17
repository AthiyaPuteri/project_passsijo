import { MoneyText } from '../../components/index.js';
import { formatIDR } from '../../utils/money.js';
import { Card } from './Card.jsx';
import { Missing } from './Missing.jsx';

const MINUS = '\u2212';

function Row({ label, children, strong = false }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={strong ? 'text-ink' : 'text-ink-2'}>{label}</dt>
      <dd className="text-right font-bold text-ink">{children}</dd>
    </div>
  );
}

/**
 * "Dana untuk order ini" (FigCraft "Detail order"): the money held when the order was sent, the part used by the filled lots, and what is still held. The contract's order has no
 * reservation (the detail route is documented with one, but its shape is not in the schema), so this card says "not available" when it is not given. Nothing is subtracted here:
 * the three amounts are shown as they are given.
 *
 * @param {{ funds: null | { held: string | null, used: string | null, remaining: string | null, usedLabel?: string, remainingLabel?: string } }} props
 */
export function OrderFundsCard({ funds }) {
  const money = (value) => (value === null ? <Missing /> : <MoneyText value={value} />);
  return (
    <Card labelledBy="dana-title">
      <h2 id="dana-title" className="text-section text-ink">Dana untuk order ini</h2>
      {funds === null ? (
        <p className="mt-4 text-body text-ink-2">Rincian dana untuk order ini belum tersedia.</p>
      ) : (
        <>
          <dl className="mt-4 flex flex-col gap-3 text-label">
            <Row label="Ditahan saat dikirim">{money(funds.held)}</Row>
            <Row label={funds.usedLabel ?? 'Terpakai untuk lot terisi'}>{funds.used === null ? <Missing /> : `${MINUS}${formatIDR(funds.used)}`}</Row>
            <div className="border-t border-line pt-3">
              <Row label={funds.remainingLabel ?? 'Masih ditahan'} strong>{money(funds.remaining)}</Row>
            </div>
          </dl>
          <p className="mt-4 text-caption text-ink-2">
            Dana yang masih ditahan kembali ke daya beli jika sisa order dibatalkan atau kedaluwarsa. Pembayaran lot yang terisi diselesaikan sesuai aturan penyelesaian; tanggal pastinya muncul di sini setelah dikonfirmasi.
          </p>
        </>
      )}
    </Card>
  );
}
