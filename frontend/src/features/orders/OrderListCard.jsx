import { useRef } from 'react';
import { Button, CellLabel, EmptyState, ErrorState, LoadingState, LotBar, MoneyText, Reveal, StatusBadge, StockLogo } from '../../components/index.js';
import { cx } from '../../utils/cx.js';
import { formatInstant } from '../../utils/dates.js';
import { formatFilledOf, formatOrderNumber, formatQuantity } from './orderFormat.js';
import { describeOrderStatus } from './orderStatus.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { Card } from './Card.jsx';
import { OrderFilter } from './OrderFilter.jsx';
import { OrderLink } from './OrderLink.jsx';
import { useLanguage, useT } from '../../i18n/index.js';
import { ORDERS_MESSAGES } from './messages.js';

/** "10 Des 2026" over "14.06 WIB", as the prototype stacks them. */
function When({ value }) {
  const t = useT(ORDERS_MESSAGES);
  const language = useLanguage();
  let text;
  try {
    text = formatInstant(value, { language });
  } catch {
    text = null;
  }
  if (text === null) return <span className="text-ink-2">{t('notAvailable')}</span>;
  const [date, time] = text.split(', ');
  return (
    <time dateTime={value} className="block whitespace-nowrap">
      <span className="block">{date}</span>
      <span className="block">{time}</span>
    </time>
  );
}

/** The tabs of the list: every order, the ones not finished yet, the finished ones. `count` is the name of its number in the server's answer. */
const TABS = [{ group: null, word: 'list.all', count: 'all' }, { group: 'OPEN', word: 'list.open', count: 'open' }, { group: 'FINISHED', word: 'list.done', count: 'finished' }];

const EMPTY = ['none', 'filtered', 'noAccount', 'noRun'];

/**
 * "Daftar order" card (FigCraft "Daftar order"): the views, the status filter, the table of ONE page of orders, and the footer. It draws the state of the read it is given (loading, failed,
 * empty in its several ways, or the page) and fetches nothing. The tabs show every order, the ones not finished yet or the finished ones, each with its number; the status select narrows to ONE status instead. Paging is the server's: the buttons ask the caller for the previous or next page. A row opens
 * its detail through the "Lihat detail" link. On a phone each row is a small card of two columns instead of a table to scroll sideways; the roles are written out because a browser may drop them
 * from a table that is laid out as a grid. The reason of a finished order and the quantities in lots come from data the caller may not have: a missing one is "Belum tersedia" or shares.
 *
 * @param {object} props
 * @param {{ status: 'loading' | 'error' | 'empty' | 'ready', polling?: boolean, reason?: 'none' | 'filtered' | 'range' | 'noAccount' | 'noRun', error?: any, retry?: () => void, retrying?: boolean, stale?: boolean,
 *   data: null | { rows: object[], page: number, pageCount: number, total: number, from: number, to: number, runNumber?: number | null } }} props.section
 * @param {number} props.page the page being shown or loading (1-based)
 * @param {string | null} props.status the status filter (null = all)
 * @param {'OPEN' | 'FINISHED' | null} props.group the tab (null = all); a status filter takes its place
 * @param {(page: number) => void} props.onPageChange
 * @param {(status: string | null) => void} props.onStatusChange
 * @param {(group: 'OPEN' | 'FINISHED' | null) => void} props.onGroupChange
 */
export function OrderListCard({ section, page, status = null, group = null, onPageChange, onStatusChange, onGroupChange }) {
  const titleRef = useRef(null);
  const t = useT(ORDERS_MESSAGES);
  const language = useLanguage();
  const data = section.data;
  const go = (next) => {
    onPageChange(next);
    titleRef.current?.focus(); // the pressed button is about to be replaced by the loading state: keep the place
  };
  const pageCount = data ? data.pageCount : page;
  const busy = section.status === 'loading';

  return (
    <Card labelledBy="daftar-order-title">
      <h2 id="daftar-order-title" ref={titleRef} tabIndex={-1} className="sr-only">{t('list.title')}</h2>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div role="group" aria-label={t('list.view')} className="inline-flex max-w-full rounded-pill bg-disabled">
          {TABS.map((tab) => {
            const chosen = status === null && tab.group === group;
            return (
              <button key={tab.word} type="button" aria-current={chosen ? 'true' : undefined} onClick={chosen ? undefined : () => onGroupChange(tab.group)} className={cx('mo-tint focus-ring min-h-11 whitespace-nowrap rounded-pill px-3 text-label text-ink sm:px-4', chosen ? 'bg-panel font-bold shadow-card' : 'hover:bg-panel/60')}>
                {t(tab.word)}{section.counts ? ` (${section.counts[tab.count]})` : ''}
              </button>
            );
          })}
        </div>
        <OrderFilter value={status} onChange={onStatusChange} />
      </div>
      {section.status === 'ready' && section.polling === true ? <p className="mt-4 text-label text-ink-2">{t('list.polling')}</p> : null}

      <Reveal status={section.status}>
        {section.status === 'loading' ? <LoadingState embedded label={t('list.loading')} shape="table" rows={5} columns={7} className="mt-6 min-h-[320px]" /> : null}
        {section.status === 'error' ? (
          <ErrorState embedded className="mt-6 justify-center" title={t('list.error')} message={describeSectionError(section.error, language)} requestId={section.error?.requestId ?? null} onRetry={section.retry} retrying={section.retrying === true} />
        ) : null}
        {section.status === 'empty' && section.reason !== 'range' ? (
          <EmptyState embedded className="mt-6 justify-center" title={EMPTY.includes(section.reason) ? t(`list.${section.reason}`) : null} description={EMPTY.includes(section.reason) ? t(`list.${section.reason}Text`) : null}
            action={section.reason === 'filtered' ? <Button variant="secondary" onClick={() => onStatusChange(null)}>{t('list.showAll')}</Button> : null} />
        ) : null}
        {section.status === 'empty' && section.reason === 'range' ? (
          <EmptyState embedded className="mt-6 justify-center" title={t('list.emptyPage')} description={t('list.emptyPageText', { count: pageCount })} action={<Button variant="secondary" onClick={() => go(1)}>{t('list.firstPage')}</Button>} />
        ) : null}

        {section.status === 'ready' ? (
          <>
            {section.stale ? <p role="status" className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{t('list.stale')}</p> : null}
            <div role="region" aria-label={t('list.table')} className="relative mt-6 lg:overflow-x-auto">
              <table role="table" className="w-full border-collapse text-body max-lg:block">
                <caption className="sr-only">{t('list.caption')}</caption>
                <thead role="rowgroup" className="max-lg:sr-only">
                  <tr role="row" className="bg-bg text-label text-ink-2">
                    <th role="columnheader" scope="col" className="rounded-l-md px-2 py-3 xl:px-4 text-left font-normal">{t('col.time')}</th>
                    <th role="columnheader" scope="col" className="px-2 py-3 xl:px-4 text-left font-normal">{t('col.order')}</th>
                    <th role="columnheader" scope="col" className="px-2 py-3 xl:px-4 text-left font-normal">{t('col.stock')}</th>
                    <th role="columnheader" scope="col" className="px-2 py-3 xl:px-4 text-right font-normal">{t('col.quantity')}</th>
                    <th role="columnheader" scope="col" className="px-2 py-3 xl:px-4 text-right font-normal">{t('col.limit')}</th>
                    <th role="columnheader" scope="col" className="px-2 py-3 xl:px-4 text-right font-normal">{t('col.filled')}</th>
                    <th role="columnheader" scope="col" className="px-2 py-3 xl:px-4 text-left font-normal">{t('col.status')}</th>
                    <th role="columnheader" scope="col" className="rounded-r-md px-2 py-3 xl:px-4 text-right font-normal">{t('col.action')}</th>
                  </tr>
                </thead>
                <tbody role="rowgroup" className="max-lg:block">
                  {data.rows.map((row) => {
                    const side = ['BUY', 'SELL'].includes(row.side) ? t(`side.${row.side}`) : String(row.side);
                    const state = describeOrderStatus(row.status, language);
                    const number = formatOrderNumber(row.id);
                    return (
                      <tr role="row" key={row.id} className="mo-tint max-lg:grid max-lg:grid-cols-[auto_minmax(0,1fr)] md:max-lg:grid-cols-5 max-lg:items-center max-lg:gap-x-4 max-lg:pb-1 max-lg:pt-4 border-b border-line align-middle last:border-b-0 hover:bg-primary-soft focus-within:bg-primary-soft">
                        <td role="cell" className="text-ink max-lg:order-3 max-lg:row-span-2 md:max-lg:row-span-1 lg:rounded-l-md lg:px-2 xl:px-4 lg:py-4"><When value={row.placedAt} /></td>
                        <th role="rowheader" scope="row" className="px-2 py-4 xl:px-4 text-left font-normal text-ink-2 max-lg:sr-only">{number}</th>
                        <td role="cell" className="max-lg:order-1 md:max-lg:col-span-3 max-lg:pb-3 lg:px-2 xl:px-4 lg:py-4">
                          <span className="flex items-center gap-3">
                            <StockLogo symbol={row.symbol} />
                            <span>
                              <span className="block whitespace-nowrap text-ink">{side} {row.symbol}</span>
                              {row.note ? <span className="mt-0.5 block text-label text-ink-2">{row.note}</span> : null}
                            </span>
                          </span>
                        </td>
                        <td role="cell" className="whitespace-nowrap text-right md:max-lg:text-left text-ink max-lg:order-4 lg:px-2 xl:px-4 lg:py-4">{formatQuantity(row.quantity, row.lotSize, language) ?? t('notAvailable')}</td>
                        <td role="cell" className="text-right md:max-lg:text-left text-ink max-lg:order-5 lg:whitespace-nowrap lg:px-2 xl:px-4 lg:py-4"><CellLabel upTo="lg">{t('limitShort')}</CellLabel><MoneyText value={row.limitPrice} symbol={false} /></td>
                        <td role="cell" className="whitespace-nowrap text-ink-2 max-lg:order-6 lg:px-2 xl:px-4 lg:py-4 lg:text-right">
                          {formatFilledOf(row.filledQuantity, row.quantity, row.lotSize, language) ?? t('notAvailable')}
                          {row.filledQuantity === null ? null : <LotBar filled={row.filledQuantity} total={row.quantity} lotSize={row.lotSize} className="mt-1.5 w-24 lg:ml-auto" />}
                        </td>
                        <td role="cell" className="text-right md:max-lg:col-span-2 max-lg:order-2 max-lg:pb-3 lg:px-2 xl:px-4 lg:py-4 lg:text-left"><StatusBadge tone={state.tone} changeValue={row.status} className="text-label xl:whitespace-nowrap">{state.label}</StatusBadge></td>
                        <td role="cell" className="text-right max-lg:order-7 lg:rounded-r-md lg:px-2 xl:px-4 lg:py-3">
                          <OrderLink to={`/app/orders/${row.id}`} className="mo-ulink focus-ring inline-flex min-h-11 items-center whitespace-nowrap -mx-1 rounded-sm px-1 text-label font-bold text-ink underline">
                            {t('list.detail')}{' '}<span className="sr-only">{t('list.orderNo', { number })}</span>
                          </OrderLink>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </Reveal>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <p role="status" className="text-label text-ink-2">
          {section.status === 'ready' ? t(data.runNumber ? 'list.showingRun' : 'list.showing', { from: data.from, to: data.to, total: data.total, run: data.runNumber, page: data.page, pages: data.pageCount }) : busy ? t('list.loadingPage', { page }) : ''}
        </p>
        {pageCount > 1 ? <div className="flex flex-wrap gap-3" role="group" aria-label={t('list.pages')}>
          <Button variant="secondary" aria-describedby="halaman-sebelumnya" disabled={section.status !== 'ready' || data.page <= 1} onClick={() => go(data.page - 1)}>{t('previous')}</Button>
          <Button variant="secondary" aria-describedby="halaman-berikutnya" disabled={section.status !== 'ready' || data.page >= data.pageCount} onClick={() => go(data.page + 1)}>{t('next')}</Button>
          <span id="halaman-sebelumnya" className="sr-only">{section.status === 'ready' && data.page > 1 ? t('list.toPage', { page: data.page - 1, pages: data.pageCount }) : t('list.noPrevious')}</span>
          <span id="halaman-berikutnya" className="sr-only">{section.status === 'ready' && data.page < data.pageCount ? t('list.toPage', { page: data.page + 1, pages: data.pageCount }) : t('list.noNext')}</span>
        </div> : null}
      </div>
    </Card>
  );
}
