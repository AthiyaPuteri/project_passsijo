import { Button, EmptyState, MoneyText, Reveal, Timestamp } from '../../components/index.js';
import { CardState } from './CardState.jsx';
import { DeferredAction } from './DeferredAction.jsx';
import { PortfolioCard } from './PortfolioCard.jsx';
import { PortfolioLink } from './PortfolioLink.jsx';
import { formatHolding } from './portfolioFormat.js';

const Missing = () => <span className="text-ink-2">Belum tersedia</span>;

/**
 * "Posisi saham" (FigCraft "Portofolio"): one row per holding as a real table (caption, column headers, the instrument as the row header). Everything in a row is GIVEN: quantities as shares
 * with the lot size, prices and values as canonical money, profit or loss with its own sign. A figure that is not given says "Belum tersedia", never zero. Nothing is multiplied or summed here.
 * "Jual" is a link to the order ticket on the Stock Detail, opened for selling (`?side=sell`); with nothing to sell it is drawn disabled with its reason. A table wider than its card scrolls inside it.
 * No holdings is told apart from holdings that could not be read (the card's own failure and retry) and from a valuation that is missing (the quantities stay, the values say "Belum tersedia").
 * Each instrument is a real link to its Stock Detail (`/app/market/{instrumentId}`, the contract's id, never the symbol) when it has a valid id; the row itself is not clickable. A position of zero shares is
 * shown as given and says so; nothing is inferred about why. When the reads of the quantity and of the valuation disagree, the row's valuation is not shown and a note offers a reload (`section.reload`).
 *
 * @param {object} props
 * @param {{ status: string, data: null | { rows: { id: number | string, symbol: string, name: string | null, ownedShares: number | null, sellableShares: number | null, lotSize: number | null,
 *   averagePrice: string | null, lastPrice: string | null, priceAsOf?: string | null, priceStale?: boolean, marketValue: string | null, unrealizedProfitLoss: string | null, instrumentId?: number | null, zero?: boolean }[],
 *   priceNote?: string | null, note?: string | null, valuationUnavailable?: boolean, readsDiffer?: boolean, hasZero?: boolean }, reload?: () => void }} props.section
 */
export function HoldingsCard({ section }) {
  const holdings = section.data ? section.data.rows : [];
  const { priceNote = null, note = null, valuationUnavailable = false, readsDiffer = false, hasZero = false } = section.data ?? {};
  return (
    <PortfolioCard labelledBy="posisi-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="posisi-title" className="text-section text-ink">Posisi saham</h2>
        {priceNote && holdings.length > 0 ? <p className="text-label text-ink-2">{priceNote}</p> : null}
      </div>
      <Reveal status={section.status}>
        {section.status !== 'ready' ? (
          <CardState section={section} loadingLabel="Memuat posisi saham…" skeleton={{ shape: 'table', rows: 4, columns: 7 }} unavailableText="Posisi saham belum tersedia." title="Posisi saham tidak dapat dimuat" />
        ) : holdings.length === 0 ? (
          <EmptyState embedded className="mt-6 justify-center" title="Belum ada saham di portofolio." description="Saham yang Anda beli akan tampil di sini." />
        ) : (
          <>
            <div role="region" aria-label="Tabel posisi saham, dapat digeser ke samping" tabIndex={0} className="focus-ring relative mt-6 overflow-x-auto rounded-sm">
              <table className="w-full min-w-[900px] border-collapse text-body">
                <caption className="sr-only">Saham yang dimiliki pada run aktif: jumlah dimiliki, jumlah yang bisa dijual, harga rata-rata, harga terakhir, nilai pasar, dan laba atau rugi belum terealisasi</caption>
                <thead>
                  <tr className="bg-bg text-label text-ink-2">
                    <th scope="col" className="rounded-l-md px-4 py-3 text-left font-normal">Saham</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Dimiliki</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Bisa dijual</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Harga rata-rata</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Harga terakhir</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Nilai pasar</th>
                    <th scope="col" className="px-4 py-3 text-right font-normal">Laba/rugi</th>
                    <th scope="col" className="rounded-r-md px-4 py-3 text-right font-normal">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {holdings.map((holding) => {
                    const owned = formatHolding(holding.ownedShares, holding.lotSize);
                    const sellable = formatHolding(holding.sellableShares, holding.lotSize);
                    const hasPage = Number.isSafeInteger(holding.instrumentId) && holding.instrumentId > 0;
                    const canSell = hasPage && holding.ownedShares !== 0 && holding.sellableShares !== 0; // not known (null) is not "nothing": the ticket and the server check it
                    return (
                      <tr key={holding.id} className="mo-tint border-b border-line align-middle last:border-b-0 hover:bg-primary-soft focus-within:bg-primary-soft">
                        <th scope="row" className="px-4 py-4 text-left font-normal">
                          {hasPage ? (
                            <PortfolioLink to={`/app/market/${holding.instrumentId}`}>
                              {holding.symbol}<span className="sr-only">, lihat detail saham</span>
                            </PortfolioLink>
                          ) : <span className="block text-ink">{holding.symbol}</span>}
                          {holding.name ? <span className="block text-label text-ink-2">{holding.name}</span> : null}
                          {holding.zero ? <span className="block text-caption text-ink-2">Jumlah dimiliki 0</span> : null}
                        </th>
                        <td className="whitespace-nowrap px-4 py-4 text-right text-ink">{owned ?? <Missing />}</td>
                        <td className="whitespace-nowrap px-4 py-4 text-right text-ink">{sellable ?? <Missing />}</td>
                        <td className="whitespace-nowrap px-4 py-4 text-right text-ink"><MoneyText value={holding.averagePrice} symbol={false} /></td>
                        <td className="whitespace-nowrap px-4 py-4 text-right text-ink">
                          <MoneyText value={holding.lastPrice} symbol={false} />
                          {holding.priceAsOf ? <span className="mt-1 block text-caption text-ink-2">per <Timestamp value={holding.priceAsOf} /></span> : null}
                          {holding.priceStale ? <span className="mt-0.5 block text-caption text-warning">Harga lama</span> : null}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-right font-bold text-ink"><MoneyText value={holding.marketValue} symbol={false} className="font-bold" /></td>
                        <td className="whitespace-nowrap px-4 py-4 text-right"><MoneyText value={holding.unrealizedProfitLoss} symbol={false} tone="auto" signed className="font-bold" /></td>
                        <td className="px-4 py-3 text-right">
                          {canSell ? (
                            <PortfolioLink to={`/app/market/${holding.instrumentId}?side=sell`}>
                              Jual{' '}<span className="sr-only">{holding.symbol}</span>
                            </PortfolioLink>
                          ) : (
                            <DeferredAction variant="link" reason={hasPage ? `Saat ini tidak ada ${holding.symbol} yang bisa dijual.` : `Halaman ${holding.symbol} belum tersedia.`}>
                              Jual{' '}<span className="sr-only">{holding.symbol}</span>
                            </DeferredAction>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {valuationUnavailable ? <p role="note" className="mt-4 rounded-md bg-warning-soft px-4 py-2 text-label text-warning">Nilai pasar dan laba/rugi belum dapat dimuat.</p> : null}
            {readsDiffer ? <p role="note" className="mt-4 rounded-md bg-warning-soft px-4 py-2 text-label text-warning">Jumlah saham dan nilainya dibaca pada waktu berbeda dan belum sama, jadi nilai yang tidak cocok tidak ditampilkan.</p> : null}
            {section.reload && (readsDiffer || valuationUnavailable) ? <div className="mt-1"><Button variant="link" onClick={section.reload}>Muat ulang</Button></div> : null}
            {hasZero ? <p className="mt-4 text-label text-ink-2">Posisi dengan jumlah 0 ditampilkan apa adanya.</p> : null}
            {note ? <p className="mt-4 text-label text-ink-2">{note}</p> : null}
          </>
        )}
      </Reveal>
    </PortfolioCard>
  );
}
