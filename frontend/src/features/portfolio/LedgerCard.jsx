import { useRef } from 'react';
import { Button, EmptyState, MoneyText, Reveal, Timestamp } from '../../components/index.js';
import { CardState } from './CardState.jsx';
import { PortfolioCard } from './PortfolioCard.jsx';
import { useT } from '../../i18n/index.js';
import { PORTFOLIO_MESSAGES } from './messages.js';


/**
 * "Mutasi kas" (FigCraft "Portofolio"): the cash movements of the run, newest first and a few at a time, each with its words, its time, its signed amount and the cash after it (as given). The two buttons under the
 * list turn its pages, in place of the prototype's "Lihat semua mutasi". No entry is made up; with none it says so.
 *
 * @param {{ section: { status: string, onPageChange?: (page: number) => void, data: null | { page?: number, pageCount?: number, entries: { id: number | string, title: string, occurredAt: string | null, detail: string | null, amount: string | null, balanceAfter?: string }[] } } }} props
 */
export function LedgerCard({ section }) {
  const t = useT(PORTFOLIO_MESSAGES);
  const ledger = section.data;
  const heading = useRef(null);
  const go = (page) => {
    section.onPageChange(page);
    heading.current?.focus(); // the pressed button goes with its page: keep the place
  };
  return (
    <PortfolioCard labelledBy="mutasi-title" className="flex flex-col">
      <h2 id="mutasi-title" ref={heading} tabIndex={-1} className="focus-ring rounded-sm text-section text-ink">{t('ledger.title')}</h2>
      <Reveal status={section.status}>
        {section.status !== 'ready' ? (
          <CardState section={section} loadingLabel={t('ledger.loading')} skeleton={{ shape: 'text', rows: 3 }} unavailableText={t('ledger.unavailable')} title={t('ledger.error')} />
        ) : ledger.entries.length === 0 ? (
          <EmptyState embedded className="mt-6 justify-center" title={t('ledger.empty')} description={t('ledger.emptyText')} />
        ) : (
          <ul aria-label={t('ledger.list')} className="mo-rows mt-6 flex flex-col">
            {ledger.entries.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 border-b border-line py-4 first:pt-0 last:border-b-0">
                <div className="min-w-0">
                  <p className="text-body text-ink">{entry.title}</p>
                  <p className="mt-0.5 text-label text-ink-2">
                    {entry.occurredAt ? <Timestamp value={entry.occurredAt} /> : t('ledger.noTime')}
                    {entry.detail ? `. ${entry.detail}` : ''}
                  </p>
                </div>
                <div className="ml-auto shrink-0 text-right">
                  <MoneyText value={entry.amount} signed />
                  {entry.balanceAfter ? <p className="mt-0.5 text-label text-ink-2">{t('ledger.balance')} <MoneyText value={entry.balanceAfter} /></p> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Reveal>
      {ledger?.pageCount > 1 ? (
        <div role="group" aria-label={t('ledger.pages')} className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-6">
          <Button variant="secondary" disabled={ledger.page <= 1} onClick={() => go(ledger.page - 1)}>{t('ledger.newer')}</Button>
          <span className="text-label text-ink-2">{t('ledger.page', { page: ledger.page, pages: ledger.pageCount })}</span>
          <Button variant="secondary" disabled={ledger.page >= ledger.pageCount} onClick={() => go(ledger.page + 1)}>{t('ledger.older')}</Button>
        </div>
      ) : null}
    </PortfolioCard>
  );
}
