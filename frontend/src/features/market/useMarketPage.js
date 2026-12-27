import { useMemo } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { isAbortError } from '../../services/appError.js';
import { getMarketApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { buildHero } from '../dashboard/dashboardModel.js';
import { useLanguage } from '../../i18n/index.js';
import { translate } from '../../i18n/translate.js';
import { isPriceOld } from '../../utils/priceChange.js';
import { MARKET_MESSAGES } from './messages.js';
import { useWatchedIds } from './pantauanContext.js';
import { useWorkspaceAccount } from './useWorkspaceAccount.js';

/** Rows of one page of the list. The contract allows 1..100; ten keeps the table (and the one price read per row) short. */
export const MARKET_PAGE_SIZE = 10;

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/** 404 QUOTE_NOT_FOUND: the server answered, and this instrument has no price. Asking again would not help, so it is not a failure. */
const hasNoPrice = (answer) => answer?.error?.status === 404;


/**
 * The data of Pasar (Batch 10b), one independent read per endpoint of the contract:
 *
 *   GET /market/indices                       the index cards
 *   GET /instruments?page&pageSize[&q]        ONE page of the list (server paging and server search), each row with the figures of its newest trading day
 *   GET /instruments/{id}/quote   per row     the last price of each instrument of THIS page, in parallel, each on its own
 *   GET /accounts                             the account box of the hero (information only)
 *
 * The page number is the caller's (the address). Changing it aborts the reads of the old page and clears their data, so a page is never shown under
 * another page's number; a quote that fails leaves that row's price "—" and the rest of the page as it is (an instrument without a price, 404, is "—" too, but not a failure to retry). The previous
 * close, the high, the low and the volume come with the list (`latestDay`); a stock without a daily bar has none, and they stay null. Whether a row is on the Pantauan comes from the layout's read (pantauanContext.js).
 * No timer, no cache, no store of business data, no write.
 *
 * @param {number} page 1-based
 * @param {string} [q] the search text ('' = the whole list)
 */
export function useMarketPage(page, q = '') {
  const api = getMarketApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const who = { context: authContext, getContext: authContextNow };
  const language = useLanguage();
  const workspace = useWorkspaceAccount();
  const watchedIds = useWatchedIds(); // from the layout's one read of the Pantauan: null = not known, so the star says nothing

  const indices = useReadResource(({ signal }) => api.getIndices({ signal }), { key: 'market:indices', ...who });
  const list = useReadResource(({ signal }) => api.listInstruments({ page, pageSize: MARKET_PAGE_SIZE, q, signal }), { key: `market:list:${page}:${q}`, ...who });

  const items = list.hasLoaded ? list.data.items : [];
  const quotes = useReadResource(
    async ({ signal }) => {
      const answers = await Promise.all(items.map((item) => api.getQuote({ instrumentId: item.instrumentId, signal }).then(
        (quote) => [item.instrumentId, { quote }],
        (error) => {
          if (isAbortError(error)) throw error;
          return [item.instrumentId, { error }];
        },
      )));
      return new Map(answers);
    },
    { key: `market:quotes:${page}:${items.map((item) => item.instrumentId).join(',')}`, enabled: list.hasLoaded && items.length > 0, ...who },
  );

  return useMemo(() => {
    const sectionOf = (resource) => {
      if (resource.error && !resource.hasLoaded) return { status: 'error', data: null, stale: false, error: resource.error, retry: resource.refresh, retrying: resource.isLoading };
      if (!resource.hasLoaded) return { status: 'loading', data: null, stale: false, error: null, retry: resource.refresh };
      return { status: 'ready', data: resource.data, stale: resource.isStale, error: resource.error, retry: resource.refresh };
    };

    const indexSection = sectionOf(indices);
    const indexView = indexSection.status === 'ready' && indexSection.data.indices.length === 0 ? { ...indexSection, status: 'empty' } : indexSection;

    const listSection = sectionOf(list);
    let listView = listSection;
    if (listSection.status === 'ready') {
      const { items: pageItems, pageSize, total } = listSection.data;
      const pageCount = Math.max(1, Math.ceil(total / pageSize));
      const quoteMap = quotes.hasLoaded ? quotes.data : null;
      const quotesLoading = pageItems.length > 0 && !quotes.hasLoaded && !quotes.error;
      const rows = pageItems.map((item) => {
        const answer = quoteMap?.get(item.instrumentId);
        const quote = answer?.quote ?? null;
        return {
          id: item.instrumentId,
          symbol: item.symbol,
          name: item.name,
          last: quote ? quote.lastPrice : null,
          observedAt: quote ? quote.observedAt : null,
          stale: isPriceOld(quote),
          previous: item.latestDay?.previousClose ?? null,
          high: item.latestDay?.high ?? null,
          low: item.latestDay?.low ?? null,
          volumeLots: item.lotSize && Number.isInteger(item.latestDay?.volume) ? Math.floor(item.latestDay.volume / item.lotSize) : null,
          watched: watchedIds ? watchedIds.has(item.instrumentId) : null,
          suspended: ['SUSPENDED', 'DELISTED'].includes(item.status) ? translate(MARKET_MESSAGES, language, `status.${item.status}`) : null,
        };
      });
      const failed = quoteMap ? pageItems.filter((item) => !quoteMap.get(item.instrumentId)?.quote && !hasNoPrice(quoteMap.get(item.instrumentId))).length : quotes.error ? pageItems.length : 0;
      const body = {
        rows,
        page,
        pageCount,
        total,
        from: pageItems.length > 0 ? (page - 1) * pageSize + 1 : 0,
        to: pageItems.length > 0 ? (page - 1) * pageSize + pageItems.length : 0,
        quotes: { loading: quotesLoading, failed, retry: quotes.refresh },
      };
      if (total === 0) listView = { ...listSection, status: 'empty', reason: q === '' ? 'catalog' : 'search' };
      else if (pageItems.length === 0) listView = { ...listSection, status: 'empty', reason: 'range', data: body };
      else listView = { ...listSection, data: body };
    }

    const hero = workspace.account ? buildHero(workspace.account, workspace.run, language) : null;
    return { hero, indices: indexView, list: listView };
  }, [indices, list, quotes, workspace.account, workspace.run, page, q, watchedIds, language]);
}
