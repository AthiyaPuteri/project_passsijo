import { MoneyText, Timestamp } from '../../components/index.js';
import { DashboardLink } from './DashboardLink.jsx';
import { Missing } from './Missing.jsx';
import { Panel, PanelHeader } from './Panel.jsx';
import { SectionView } from './SectionView.jsx';

const Amount = ({ value, ...rest }) => (value === null ? <Missing /> : <MoneyText value={value} symbol={false} {...rest} />);

/**
 * "Posisi saham" card (FigCraft Beranda), from GET .../positions with the valuation of GET .../performance (price, value, profit or loss
 * of each holding) and the lot size of GET /instruments. A figure one of those does not give is "—" (Belum tersedia), never zero.
 * Prices carry no "Rp". A wide table scrolls inside its card instead of widening the page.
 *
 * @param {{ section: object }} props
 */
export function PositionsCard({ section }) {
  return (
    <Panel labelledBy="posisi-title" className="flex flex-col" busy={section.status === 'loading'}>
      <PanelHeader id="posisi-title" title="Posisi saham" pillar="invest" pillarLabel="INVEST" action={<DashboardLink to="/app/portfolio">Lihat portofolio</DashboardLink>} />
      <SectionView section={section} loadingLabel="Memuat posisi…" emptyTitle="Belum ada saham di portofolio." emptyDescription="Saham yang Anda beli akan tampil di sini." placeholderClass="min-h-[260px]" skeleton={{ shape: 'table', rows: 4, columns: 6 }}>
        {(positions) => (
          <>
            <div role="region" aria-label="Tabel posisi saham, dapat digeser ke samping" tabIndex={0} className="focus-ring relative mt-6 overflow-x-auto rounded-sm">
              <table className="w-full min-w-[640px] border-collapse whitespace-nowrap text-body">
                <caption className="sr-only">Saham yang dimiliki pada run aktif</caption>
                <thead>
                  <tr className="border-b border-line text-ink-2">
                    <th scope="col" className="py-3 pr-3 text-left font-normal">Saham</th>
                    <th scope="col" className="px-3 py-3 text-center font-normal">Lot</th>
                    <th scope="col" className="px-3 py-3 text-right font-normal">Harga rata-rata</th>
                    <th scope="col" className="px-3 py-3 text-right font-normal">Harga terakhir</th>
                    <th scope="col" className="px-3 py-3 text-right font-normal">Nilai pasar</th>
                    <th scope="col" className="py-3 pl-3 text-right font-normal">Laba/rugi</th>
                  </tr>
                </thead>
                <tbody>
                  {positions.map((position) => (
                    <tr key={position.id} className="mo-tint border-b border-line hover:bg-primary-soft">
                      <th scope="row" className="py-4 pr-3 text-left font-normal">
                        <span className="block text-ink">{position.ticker}</span>
                        <span className="block text-label text-ink-2">{position.shares.toLocaleString('id-ID')} lembar</span>
                      </th>
                      <td className="px-3 py-4 text-center text-ink">{position.lots === null ? <Missing /> : position.lots}</td>
                      <td className="px-3 py-4 text-right text-ink"><Amount value={position.averagePrice} /></td>
                      <td className="px-3 py-4 text-right text-ink">
                        <Amount value={position.lastPrice} />
                        {position.priceStale ? (
                          <span className="mt-1 block text-caption text-warning">
                            Harga lama{position.priceAsOf ? <>, per <Timestamp value={position.priceAsOf} /></> : null}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-4 text-right font-bold text-ink"><Amount value={position.marketValue} className="font-bold" /></td>
                      <td className="py-4 pl-3 text-right"><Amount value={position.unrealizedProfitLoss} tone="auto" signed className="font-bold" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-auto pt-8 text-label text-ink-2">
              Laba/rugi belum terealisasi. Harga rata-rata sudah termasuk biaya beli; nilai dihitung dari harga terakhir yang tersedia.
            </p>
          </>
        )}
      </SectionView>
    </Panel>
  );
}
