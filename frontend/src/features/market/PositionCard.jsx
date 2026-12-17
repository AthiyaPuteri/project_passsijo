import { ErrorState, LoadingState, MoneyText, Reveal } from '../../components/index.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { Card } from './Card.jsx';
import { Missing } from './Missing.jsx';
import { NUMBER_ID } from './format.js';

function Row({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-ink-2">{label}</dt>
      <dd className="text-right text-ink">{children}</dd>
    </div>
  );
}

const UNAVAILABLE = { noAccount: 'Belum ada akun simulasi, jadi posisi belum dapat ditampilkan.', noRun: 'Belum ada run simulasi aktif, jadi posisi belum dapat ditampilkan.' };

/** Whole lots when the quantity divides by the lot size; otherwise the shares alone (never a rounded lot). */
function holding(shares, lotSize) {
  const text = `${NUMBER_ID.format(shares)} lembar`;
  return lotSize !== null && shares % lotSize === 0 ? `${NUMBER_ID.format(shares / lotSize)} lot (${text})` : text;
}

/**
 * "Posisi Anda" (FigCraft "Detail saham"): what the customer holds of this instrument in the selected account and run. It draws the state of the read: loading,
 * failed (with its own retry), no account or run to read for, nothing held, or the position. What is not given is "Belum tersedia". "Jual" turns the order ticket of the page to selling; it is there only when there is a ticket and something that may be sold (the server checks the order itself).
 *
 * @param {object} props
 * @param {{ status: 'loading' | 'error' | 'unavailable' | 'none' | 'ready', reason?: 'noAccount' | 'noRun', error?: any, retry?: () => void, retrying?: boolean,
 *   data?: { shares: number, sellableShares: number | null, averageCost: string | null, unrealizedProfitLoss: string | null } }} props.section
 * @param {number | null} props.lotSize shares per lot
 * @param {(() => void) | null} [props.onSell] turns the ticket to selling; null = the page has no ticket to fill in
 */
export function PositionCard({ section, lotSize, onSell = null }) {
  const canSell = onSell !== null && section.status === 'ready' && section.data.sellableShares !== 0;
  return (
    <Card labelledBy="posisi-anda-title">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 id="posisi-anda-title" className="text-section text-ink">Posisi Anda</h2>
        {canSell ? <button type="button" onClick={onSell} className="focus-ring min-h-11 min-w-11 cursor-pointer rounded-sm px-1 text-label font-bold text-ink underline">Jual</button> : null}
      </div>
      <Reveal status={section.status}>
        {section.status === 'loading' ? <LoadingState embedded label="Memuat posisi…" shape="facts" rows={4} className="mt-3 min-h-24" /> : null}
        {section.status === 'error' ? (
          <ErrorState embedded className="mt-3" title="Posisi tidak dapat dimuat" message={describeSectionError(section.error)} requestId={section.error?.requestId ?? null} onRetry={section.retry} retrying={section.retrying === true} />
        ) : null}
        {section.status === 'unavailable' ? <p className="mt-3 text-body text-ink-2">{UNAVAILABLE[section.reason]}</p> : null}
        {section.status === 'none' ? <p className="mt-3 text-body text-ink-2">Anda belum memiliki saham ini pada run ini.</p> : null}
        {section.status === 'ready' ? (
          <dl className="mt-3 flex flex-col gap-3 text-body">
            <Row label="Dimiliki">{holding(section.data.shares, lotSize)}</Row>
            <Row label="Bisa dijual sekarang">{section.data.sellableShares === null ? <Missing /> : holding(section.data.sellableShares, lotSize)}</Row>
            <Row label="Harga rata-rata">{section.data.averageCost === null ? <Missing /> : <MoneyText value={section.data.averageCost} symbol={false} className="font-bold" />}</Row>
            <Row label="Laba/rugi belum terealisasi">{section.data.unrealizedProfitLoss === null ? <Missing /> : <MoneyText value={section.data.unrealizedProfitLoss} symbol={false} tone="auto" signed className="font-bold" />}</Row>
          </dl>
        ) : null}
      </Reveal>
    </Card>
  );
}
