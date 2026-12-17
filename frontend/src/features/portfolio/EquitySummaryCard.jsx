import { Button, MoneyText, Reveal } from '../../components/index.js';
import { CardState } from './CardState.jsx';
import { PortfolioCard } from './PortfolioCard.jsx';
import { PortfolioMetric } from './PortfolioMetric.jsx';

/**
 * "Total ekuitas" (FigCraft "Portofolio"): the total, and the figures beside it in three groups (Kas, Saham, Laba/rugi). Every amount is GIVEN, as a canonical money string or `null`; nothing is added,
 * subtracted or derived here, and a missing figure says "Belum tersedia", never zero. `formulaNote` (the line under the total) and `notes` (an incomplete or old valuation, figures that contradict the
 * contract's formula, a read that did not answer) are shown only when the caller has them. The percentage return is its own figure: when it is not given it says "Belum tersedia". Without data of its own the
 * card says so (loading, failed with its retry, or no source).
 *
 * @param {{ section: { status: string, data: null | { totalEquity: string | null, formulaNote?: string | null, notes?: string[], partial?: { performanceMissing: boolean, cashMissing: boolean },
 *   cash: { settled: string | null, buyingPower: string | null, withdrawable: string | null },
 *   stocks: { marketValue: string | null, payableUnsettled: string | null, receivableUnsettled: string | null },
 *   profitLoss: { unrealized: string | null, realized: string | null, returnPercent: string | null }, readsDiffer?: boolean }, reload?: () => void } }} props
 */
export function EquitySummaryCard({ section }) {
  const equity = section.data;
  const notes = equity ? [...(equity.notes ?? []), ...(equity.partial?.performanceMissing ? ['Ekuitas dan laba/rugi belum dapat dimuat.'] : []), ...(equity.partial?.cashMissing ? ['Rincian kas belum dapat dimuat.'] : [])] : [];
  return (
    <PortfolioCard labelledBy="ekuitas-title" className="flex flex-col">
      <h2 id="ekuitas-title" className="text-label font-normal text-ink-2">Total ekuitas</h2>
      <Reveal status={section.status}>
        {section.status !== 'ready' ? (
          <CardState section={section} loadingLabel="Memuat total ekuitas…" skeleton={{ shape: 'figure', rows: 6 }} unavailableText="Total ekuitas belum tersedia." title="Total ekuitas tidak dapat dimuat" />
        ) : (
          <>
            <p className="mt-3"><MoneyText value={equity.totalEquity} size="display" className="max-[359px]:text-[22px] max-[359px]:leading-8" /></p>
            {equity.formulaNote ? <p className="mt-2 text-label text-ink-2">{equity.formulaNote}</p> : null}
            {notes.map((note) => <p key={note} role="note" className="mt-2 rounded-md bg-warning-soft px-4 py-2 text-label text-warning">{note}</p>)}
            {equity.readsDiffer ? <p role="note" className="mt-2 rounded-md bg-warning-soft px-4 py-2 text-label text-warning">Angka kas dan ekuitas dibaca pada waktu berbeda dan belum sama.</p> : null}
            {section.reload && (equity.readsDiffer || equity.partial?.performanceMissing || equity.partial?.cashMissing) ? <div className="mt-1"><Button variant="link" onClick={section.reload}>Muat ulang</Button></div> : null}
            <hr className="my-6 border-line" />
            <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">
              <div role="group" aria-labelledby="ekuitas-kas">
                <h3 id="ekuitas-kas" className="text-sub text-ink">Kas</h3>
                <dl className="mt-3 flex flex-col gap-3">
                  <PortfolioMetric label="Kas settle" value={equity.cash.settled} />
                  <PortfolioMetric label="Daya beli" value={equity.cash.buyingPower} />
                  <PortfolioMetric label="Bisa ditarik" value={equity.cash.withdrawable} />
                </dl>
              </div>
              <div role="group" aria-labelledby="ekuitas-saham">
                <h3 id="ekuitas-saham" className="text-sub text-ink">Saham</h3>
                <dl className="mt-3 flex flex-col gap-3">
                  <PortfolioMetric label="Nilai pasar" value={equity.stocks.marketValue} />
                  <PortfolioMetric label="Utang beli belum settle" value={equity.stocks.payableUnsettled} />
                  <PortfolioMetric label="Piutang jual belum settle" value={equity.stocks.receivableUnsettled} />
                </dl>
              </div>
              <div role="group" aria-labelledby="ekuitas-laba">
                <h3 id="ekuitas-laba" className="text-sub text-ink">Laba/rugi</h3>
                <dl className="mt-3 flex flex-col gap-3">
                  <PortfolioMetric label="Belum terealisasi" value={equity.profitLoss.unrealized} tone="auto" />
                  <PortfolioMetric label="Sudah terealisasi" value={equity.profitLoss.realized} />
                  <PortfolioMetric label="Imbal hasil (%)" value={null} text={equity.profitLoss.returnPercent ?? 'Belum tersedia'} />
                </dl>
              </div>
            </div>
          </>
        )}
      </Reveal>
    </PortfolioCard>
  );
}
