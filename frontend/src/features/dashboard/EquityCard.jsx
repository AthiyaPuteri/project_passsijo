import { EquityHead, Icon, MoneyText, StaleNotice } from '../../components/index.js';
import { Missing } from './Missing.jsx';
import { Panel } from './Panel.jsx';
import { SectionView } from './SectionView.jsx';
import { useT } from '../../i18n/index.js';
import { isPositiveMoney } from '../../utils/money.js';
import { DASHBOARD_MESSAGES } from './messages.js';

function Figure({ label, value }) {
  return (
    <div className="grow basis-32">
      <dt className="text-label text-ink-2">{label}</dt>
      <dd className="mt-1 text-sub text-ink">{value === null ? <Missing /> : <MoneyText value={value} className="font-bold" />}</dd>
    </div>
  );
}

function Content({ equity }) {
  const t = useT(DASHBOARD_MESSAGES);
  return (
    <div className="flex flex-col gap-4">
      {equity.consistent ? null : <p role="status" className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{t('equity.inconsistent')}</p>}
      {equity.valuationStale ? <StaleNotice asOf={equity.asOf} message={t('equity.stale')} /> : null}
      {equity.valuationComplete ? null : <p className="text-label text-ink-2">{t('equity.incomplete')}</p>}
      <dl className="flex flex-wrap gap-4">
        <Figure label={t('equity.buyingPower')} value={equity.buyingPower} />
        <Figure label={t('equity.stocks')} value={equity.stocks} />
      </dl>
      {equity.held !== null && isPositiveMoney(equity.held) ? (
        <p className="flex flex-wrap items-center gap-2 rounded-md bg-bg px-4 py-3 text-body text-ink-2">
          <Icon name="hourglass" size={20} />
          {t('equity.held')}
          <MoneyText value={equity.held} className="ml-auto font-bold" />
        </p>
      ) : null}
    </div>
  );
}

/**
 * "Total ekuitas" card of the Beranda, from GET .../performance and GET .../cash, the same as in the mobile app: on teal what the account is worth, below it where the money is. "Dana ditahan" (open buy
 * orders) is there only while something is held: without it the buying power does not seem to match the total. A figure the service does not give is "Belum tersedia", never zero. The composition,
 * the capital of the run and the realised profit or loss are on Portofolio.
 *
 * @param {{ section: object }} props the state of the performance read; `section.data` is built by dashboardModel.buildEquity
 */
export function EquityCard({ section }) {
  const t = useT(DASHBOARD_MESSAGES);
  return (
    <Panel labelledBy="ekuitas-title" busy={section.status === 'loading'}>
      <EquityHead id="ekuitas-title" equity={section.status === 'ready' ? section.data : null} />
      <SectionView section={section} loadingLabel={t('equity.loading')} emptyTitle={t('equity.empty')} placeholderClass="min-h-[200px]" skeleton={{ shape: 'figure', rows: 2 }}>
        {(equity) => <Content equity={equity} />}
      </SectionView>
    </Panel>
  );
}
