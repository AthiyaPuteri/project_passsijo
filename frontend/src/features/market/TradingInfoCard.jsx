import { MoneyText } from '../../components/index.js';
import { NUMBER_ID } from './format.js';
import { Card } from './Card.jsx';
import { Missing } from './Missing.jsx';

function Row({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-ink-2">{label}</dt>
      <dd className="text-right text-ink">{children}</dd>
    </div>
  );
}

/**
 * "Harga hari ini" and "Aturan perdagangan" (FigCraft "Detail saham"): today's session figures and the trading rules of the instrument, in two lists
 * of one card. A figure that is not given is "Belum tersedia", never zero (today's figures come from the latest daily bar when it is the server's today, and the volume has no unit because the contract names none; the contract gives the tick ladder
 * and price limits as objects of no documented shape, so they are not shown).
 *
 * @param {{ today: { open: string | null, high: string | null, low: string | null, previousClose: string | null, volume: number | null, inProgress?: boolean }, rules: { lotSize: string | null, tick: string | null, range: string | null, orderType: string | null, settlement: string | null } }} props
 */
export function TradingInfoCard({ today, rules }) {
  const rule = (value, bold = false) => (value === null ? <Missing /> : <span className={bold ? 'font-bold' : undefined}>{value}</span>);
  const price = (value) => (value === null ? <Missing /> : <MoneyText value={value} symbol={false} className="font-bold" />);
  return (
    <Card label="Harga hari ini dan aturan perdagangan">
      <div className="grid gap-x-12 gap-y-8 md:grid-cols-2">
        <section aria-labelledby="harga-hari-ini-title">
          <h2 id="harga-hari-ini-title" className="text-section text-ink">Harga hari ini</h2>
          {today.inProgress ? <p className="mt-1 text-label text-ink-2">Sesi masih berjalan</p> : null}
          <dl className="mt-3 flex flex-col gap-3 text-body">
            <Row label="Pembukaan">{price(today.open)}</Row>
            <Row label="Tertinggi">{price(today.high)}</Row>
            <Row label="Terendah">{price(today.low)}</Row>
            <Row label="Penutupan kemarin">{price(today.previousClose)}</Row>
            <Row label="Volume">{today.volume === null ? <Missing /> : NUMBER_ID.format(today.volume)}</Row>
          </dl>
        </section>
        <section aria-labelledby="aturan-title">
          <h2 id="aturan-title" className="text-section text-ink">Aturan perdagangan</h2>
          <dl className="mt-3 flex flex-col gap-3 text-body">
            <Row label="Ukuran lot">{rule(rules.lotSize)}</Row>
            <Row label="Kelipatan harga">{rule(rules.tick, true)}</Row>
            <Row label="Rentang harga hari ini">{rule(rules.range)}</Row>
            <Row label="Jenis order">{rule(rules.orderType)}</Row>
            <Row label="Penyelesaian">{rule(rules.settlement)}</Row>
          </dl>
        </section>
      </div>
    </Card>
  );
}
