import { MoneyText } from '../../components/index.js';
import { formatIDR } from '../../utils/money.js';
import { Card } from './Card.jsx';
import { Missing } from './Missing.jsx';
import { formatQuantity } from './orderFormat.js';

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
 * "Dana untuk order ini" (FigCraft "Detail order"): the money held when the order was sent, the part used by the filled lots, and what is still held. The contract gives only what is
 * held NOW (orderDetailModel.js): `held` and `used` left out means the row is not drawn, null means "not available". Nothing is subtracted here. A sell order holds shares, not money
 * (`remainingShares`).
 *
 * @param {{ funds: null | { held?: string | null, used?: string | null, remaining?: string | null, remainingShares?: number, released?: boolean, usedLabel?: string, remainingLabel?: string }, lotSize?: number | null }} props
 */
export function OrderFundsCard({ funds, lotSize = null }) {
  const shares = Number.isSafeInteger(funds?.remainingShares);
  const money = (value) => (value === null ? <Missing /> : <MoneyText value={value} />);
  return (
    <Card labelledBy="dana-title">
      <h2 id="dana-title" className="text-section text-ink">Dana untuk order ini</h2>
      {funds === null ? (
        <p className="mt-4 text-body text-ink-2">Rincian dana untuk order ini belum tersedia.</p>
      ) : (
        <>
          <dl className="mt-4 flex flex-col gap-3 text-label">
            {funds.held === undefined ? null : <Row label="Ditahan saat dikirim">{money(funds.held)}</Row>}
            {funds.used === undefined ? null : <Row label={funds.usedLabel ?? 'Terpakai untuk lot terisi'}>{funds.used === null ? <Missing /> : `${MINUS}${formatIDR(funds.used)}`}</Row>}
            <div className={funds.held === undefined && funds.used === undefined ? '' : 'border-t border-line pt-3'}>
              <Row label={funds.remainingLabel ?? (shares ? 'Saham masih ditahan' : 'Masih ditahan')} strong>{shares ? formatQuantity(funds.remainingShares, lotSize) : money(funds.remaining)}</Row>
            </div>
          </dl>
          <p className="mt-4 text-caption text-ink-2">
            {funds.released
              ? `Tidak ada lagi ${shares ? 'saham' : 'dana'} yang ditahan untuk order ini.`
              : shares
                ? 'Saham yang masih ditahan bisa dijual lagi jika sisa order dibatalkan atau kedaluwarsa.'
                : 'Dana yang masih ditahan kembali ke daya beli jika sisa order dibatalkan atau kedaluwarsa. Pembayaran lot yang terisi diselesaikan sesuai aturan penyelesaian; tanggal pastinya muncul di sini setelah dikonfirmasi.'}
          </p>
        </>
      )}
    </Card>
  );
}
