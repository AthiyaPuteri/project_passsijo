import { CellLabel, MoneyText, StockLogo, Timestamp } from '../../components/index.js';
import { cx } from '../../utils/cx.js';
import { DashboardLink } from './DashboardLink.jsx';
import { Missing } from './Missing.jsx';
import { Panel, PanelHeader } from './Panel.jsx';
import { SectionView } from './SectionView.jsx';
import { useT } from '../../i18n/index.js';
import { DASHBOARD_MESSAGES } from './messages.js';

// up to a tablet each fact has its name above it: two on a line on a phone, four on a tablet
const FACT = 'text-ink max-md:col-span-2 lg:px-2 lg:py-4 lg:text-right';

const Amount = ({ value, ...rest }) => (value === null ? <Missing /> : <MoneyText value={value} symbol={false} {...rest} />);

/**
 * "Posisi saham" card (FigCraft Beranda), from GET .../positions with the valuation of GET .../performance (price, value, profit or loss
 * of each holding) and the lot size of GET /instruments. A figure one of those does not give is "—" (Belum tersedia), never zero.
 * Prices carry no "Rp". Below 1024 px each row is stacked (roles written out, as in OrderListCard), because old prices and large amounts do not fit on one line of a tablet.
 *
 * @param {{ section: object }} props
 */
export function PositionsCard({ section }) {
  const t = useT(DASHBOARD_MESSAGES);
  return (
    <Panel labelledBy="posisi-title" className="flex flex-col" busy={section.status === 'loading'}>
      <PanelHeader id="posisi-title" title={t('positions.title')} action={<DashboardLink to="/app/portfolio">{t('positions.open')}</DashboardLink>} />
      <SectionView section={section} loadingLabel={t('positions.loading')} emptyTitle={t('positions.empty')} emptyDescription={t('positions.emptyText')} placeholderClass="min-h-[260px]" skeleton={{ shape: 'table', rows: 4, columns: 6 }}>
        {(positions) => (
          <>
            <div role="region" aria-label={t('positions.table')} className="relative mt-6 lg:overflow-x-auto">
              <table role="table" className="w-full border-collapse text-label max-lg:block lg:whitespace-nowrap">
                <caption className="sr-only">{t('positions.caption')}</caption>
                <thead role="rowgroup" className="max-lg:sr-only">
                  <tr role="row" className="bg-bg text-label text-ink-2">
                    <th role="columnheader" scope="col" className="rounded-l-md py-3 pl-4 pr-2 text-left font-normal">{t('col.stock')}</th>
                    <th role="columnheader" scope="col" className="px-2 py-3 text-right font-normal">{t('col.lots')}</th>
                    <th role="columnheader" scope="col" className="px-2 py-3 text-right font-normal">{t('col.average')}</th>
                    <th role="columnheader" scope="col" className="px-2 py-3 text-right font-normal">{t('col.last')}</th>
                    <th role="columnheader" scope="col" className="px-2 py-3 text-right font-normal">{t('col.value')}</th>
                    <th role="columnheader" scope="col" className="rounded-r-md py-3 pl-2 pr-4 text-right font-normal">{t('col.pl')}</th>
                  </tr>
                </thead>
                <tbody role="rowgroup" className="max-lg:block">
                  {positions.map((position) => (
                    <tr role="row" key={position.id} className="mo-tint max-lg:grid max-lg:grid-cols-4 max-lg:items-start max-lg:gap-3 max-lg:py-4 border-b border-line last:border-b-0 hover:bg-primary-soft">
                      <th role="rowheader" scope="row" className="text-left font-normal max-lg:col-span-3 lg:py-4 lg:pl-4 lg:pr-2">
                        <span className="flex items-center gap-3">
                          <StockLogo symbol={position.ticker} />
                          <span>
                            <span className="block font-bold text-ink">{position.ticker}</span>
                            <span className="block text-label text-ink-2">{t('shares', { count: position.shares.toLocaleString('id-ID') })}</span>
                          </span>
                        </span>
                      </th>
                      <td role="cell" className="text-right text-ink lg:px-2 lg:py-4"><CellLabel upTo="lg" className="block">{t('col.lots')}</CellLabel>{position.lots === null ? <Missing /> : position.lots.toLocaleString('id-ID')}</td>
                      <td role="cell" className={FACT}><CellLabel upTo="lg" className="block">{t('col.average')}</CellLabel><Amount value={position.averagePrice} isPrice /></td>
                      <td role="cell" className={FACT}>
                        <CellLabel upTo="lg" className="block">{t('col.last')}</CellLabel>
                        <Amount value={position.lastPrice} isPrice />
                        {position.priceStale ? (
                          <span className="mt-1 block text-caption text-warning">
                            {t('positions.oldPrice')}{position.priceAsOf ? <>{t('per')} <Timestamp value={position.priceAsOf} /></> : null}
                          </span>
                        ) : null}
                      </td>
                      <td role="cell" className={FACT}><CellLabel upTo="lg" className="block">{t('col.value')}</CellLabel><Amount value={position.marketValue} /></td>
                      <td role="cell" className={cx(FACT, 'lg:pr-4')}><CellLabel upTo="lg" className="block">{t('col.pl')}</CellLabel><Amount value={position.unrealizedProfitLoss} tone="auto" signed /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-auto pt-8 text-label text-ink-2">
              {t('positions.note')}
            </p>
          </>
        )}
      </SectionView>
    </Panel>
  );
}
