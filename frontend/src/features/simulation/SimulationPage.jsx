import { buttonClass, DetailRow, InlineNotice, StatusBadge } from '../../components/index.js';
import { useT } from '../../i18n/index.js';
import { SIMULATION_MESSAGES } from './messages.js';

const BASE = import.meta.env.BASE_URL;
const CARD = 'min-w-0 rounded-card bg-panel p-5 shadow-card sm:p-8';
const DIFFERENT = ['money', 'price', 'order', 'fee', 'result'];
const SAME = ['lot', 'limit'];

/** A plain link, for when no router link is given (tests, the page drawn on its own). */
function PlainLink({ to, className, children }) {
  return <a href={to} className={className}>{children}</a>;
}

/**
 * "Simulasi dan akun asli" (FigCraft s51): what differs, in a table, and what stays the same. Seven facts, all fixed text. It never offers a real account: that column says "Segera hadir" and the notice asks for no real PIN here.
 * On a phone the two columns stay side by side and the name of each row stands above them (roles written out, because a table drawn as a grid loses its own).
 *
 * @param {{ Link?: (props: { to: string, className?: string, children: React.ReactNode }) => React.ReactNode }} props the router's link, from the route
 */
export function SimulationPage({ Link = PlainLink }) {
  const t = useT(SIMULATION_MESSAGES);
  const head = (key, tone) => (
    <th role="columnheader" scope="col" className="pb-4 text-left align-bottom font-normal md:pr-4">
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-bold text-ink">{t(key)}</span> <StatusBadge tone={tone}>{t(`${key}.badge`)}</StatusBadge></span>
    </th>
  );
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-page font-bold text-ink">{t('title')}</h1>
      <div className="grid items-start gap-6 lg:grid-cols-golden">
        <section aria-labelledby="berbeda-title" className={CARD}>
          <h2 id="berbeda-title" className="text-section text-ink">{t('different')}</h2>
          <table role="table" className="mt-6 w-full border-collapse text-body max-md:block">
            <caption className="sr-only">{t('caption')}</caption>
            <thead role="rowgroup" className="max-md:block">
              <tr role="row" className="border-b border-line max-md:grid max-md:grid-cols-2 max-md:gap-x-4">
                <td role="cell" className="max-md:sr-only" />
                {head('sim', 'simulasi')}
                {head('real', 'netral')}
              </tr>
            </thead>
            <tbody role="rowgroup" className="max-md:block">
              {DIFFERENT.map((key) => (
                <tr role="row" key={key} className="border-b border-line align-top last:border-b-0 max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:gap-y-1 max-md:py-4">
                  <th role="rowheader" scope="row" className="text-left text-label font-normal text-ink-2 max-md:col-span-2 md:w-1/5 md:py-4 md:pr-4">{t(key)}</th>
                  <td role="cell" className="text-ink md:w-2/5 md:py-4 md:pr-4">{t(`${key}.sim`)}</td>
                  <td role="cell" className="text-ink md:py-4 md:pr-4">{t(`${key}.real`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section aria-labelledby="sama-title" className={CARD}>
          <img src={`${BASE}assets/illustrations/simulasi-akun-asli.webp`} alt="" width={820} height={420} className="block h-auto w-full rounded-md bg-surface-butter object-cover object-[50%_30%] sm:max-lg:h-56" />
          <h2 id="sama-title" className="mt-6 text-section text-ink">{t('same')}</h2>
          <dl className="mt-4 flex flex-col gap-3 text-body">
            {SAME.map((key) => <DetailRow key={key} label={t(key)}>{t(`${key}.text`)}</DetailRow>)}
          </dl>
          <InlineNotice tone="info" className="mt-6">{t('warning')}</InlineNotice>
          <Link to="/app/market" className={buttonClass('primary', 'mt-6 w-full')}><span className="mo-face">{t('action')}</span></Link>
        </section>
      </div>
    </div>
  );
}
