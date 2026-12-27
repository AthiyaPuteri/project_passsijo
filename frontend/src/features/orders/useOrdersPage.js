import { useMemo, useState } from 'react';
import { readRequestContext, useRequestContext } from '../../hooks/requestContext.js';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getMarketApi, getOrderApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { buildHero } from '../dashboard/dashboardModel.js';
import { useLanguage } from '../../i18n/index.js';
import { shouldPollPage } from './orderPolling.js';
import { usePolledValue } from './usePolledValue.js';
import { useWorkspaceAccount } from '../market/useWorkspaceAccount.js';

/** Rows of one page of the list (the contract allows 1..100). */
export const ORDERS_PAGE_SIZE = 10;

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/**
 * The data of the order list (Batch 11b), one independent read per endpoint of the contract:
 *
 *   GET /accounts                                              the account and run (handed to the workspace store; the box in the hero)
 *   GET /orders?accountId&paperRunId[&status]&page&pageSize    ONE page of the orders of THIS account and run (server paging; one status at most)
 *   GET /instruments?page=1&pageSize=100                       the lot size of each instrument (an order carries shares only); without it quantities are shown in shares
 *
 * POLLING (Batch 11c): while at least one order of the page on screen is not finished (anything but FILLED, CANCELED, REJECTED, EXPIRED; UNKNOWN is not finished), ONE poller reads the same page
 * again (the existing poller, hooks/usePolling.js; never one per row). Its answer replaces the page, so with a status filter an order that moved out of the filter leaves the list and the
 * total changes: the list never shows an order that contradicts the filter. The address, the page and the filter are never changed by it, and a page that becomes empty is said so (no
 * silent move to another page). A failed poll keeps the last page and says it may be out of date (`stale`). The orders read this way and the lot sizes are two different reads, not one snapshot.
 *
 * The order read is keyed by the status and the page AND by the request context (session, workspace, account, run): changing any of them aborts the read and clears its data, so an
 * answer for another page, filter, account or run is never shown (and the service refuses an answer whose page, run or orders do not belong to what was asked). No account or no run
 * means NO order request: the list says so. There is no timer, no auto-refresh, no cache, no store of business data, no write.
 *
 * @param {{ status: string | null, page: number }} filters the filters of the address (utils/orderFilters.js)
 */
export function useOrdersPage({ status, group = null, page }) {
  const orderApi = getOrderApi();
  const marketApi = getMarketApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const requestContext = useRequestContext();
  const workspace = useWorkspaceAccount();
  const { accountId, runId, ready } = workspace;

  const listKey = `orders:list:${status ?? group ?? '-'}:${page}`;
  const readPage = ({ signal }) => orderApi.listOrders({ accountId, paperRunId: runId, status, group, page, pageSize: ORDERS_PAGE_SIZE, signal });
  const orders = useReadResource(readPage, { key: listKey, context: requestContext, getContext: readRequestContext, enabled: ready });
  const poll = usePolledValue({
    task: readPage,
    enabled: ready && orders.hasLoaded && shouldPollPage(orders.data.orders),
    done: (answer) => !shouldPollPage(answer.orders),
    key: listKey,
    context: requestContext,
    getContext: readRequestContext,
  });
  const answer = poll.value ?? (orders.hasLoaded ? orders.data : null);
  // The counts are of the run, whatever the tab: they stay on the tabs while another tab loads, and go when the run changes.
  const [kept, setKept] = useState({ runId: null, counts: null });
  if (answer && answer.counts !== kept.counts) setKept({ runId, counts: answer.counts });
  const counts = kept.runId === runId ? kept.counts : null;
  const lots = useReadResource(({ signal }) => marketApi.listInstruments({ page: 1, pageSize: 100, signal }), { key: 'orders:lots', context: authContext, getContext: authContextNow });

  const language = useLanguage();
  return useMemo(() => {
    const hero = workspace.account ? buildHero(workspace.account, workspace.run, language) : null;
    const base = { stale: false, error: null, retry: orders.refresh };
    let list;
    if (!ready) {
      if (workspace.accountsStatus === 'error') list = { ...base, status: 'error', data: null, error: new Error('accounts'), retry: workspace.retryAccounts };
      else if (workspace.accountsStatus === 'loading') list = { ...base, status: 'loading', data: null };
      else list = { ...base, status: 'empty', reason: workspace.accountId === null ? 'noAccount' : 'noRun', data: null };
    } else if (orders.error && !orders.hasLoaded) {
      list = { ...base, status: 'error', data: null, error: orders.error, retrying: orders.isLoading };
    } else if (!orders.hasLoaded) {
      list = { ...base, status: 'loading', data: null };
    } else {
      const { orders: items, pageSize, total } = answer;
      const lotSizes = new Map(lots.hasLoaded ? lots.data.items.map((item) => [item.instrumentId, item.lotSize]) : []);
      const rows = items.map((order) => ({
        id: order.orderId,
        placedAt: order.placedAt,
        side: order.side,
        symbol: order.symbol,
        quantity: order.quantity,
        lotSize: lotSizes.get(order.instrumentId) ?? null,
        limitPrice: order.limitPrice,
        filledQuantity: order.filledQuantity,
        status: order.status,
        note: null, // the reason of a finished order is a code (terminalReasonCode) with no documented wording: it is not shown (ORD-07)
      }));
      const pageCount = Math.max(1, Math.ceil(total / pageSize));
      const data = {
        rows,
        page,
        pageCount,
        total,
        from: items.length > 0 ? (page - 1) * pageSize + 1 : 0,
        to: items.length > 0 ? (page - 1) * pageSize + items.length : 0,
        runNumber: workspace.run?.runNumber ?? null,
      };
      list = { ...base, status: 'ready', stale: orders.isStale || poll.failed, error: orders.error, polling: poll.active && !poll.failed, data };
      if (total === 0) list = { ...list, status: 'empty', reason: status === null && group === null ? 'none' : 'filtered' };
      else if (items.length === 0) list = { ...list, status: 'empty', reason: 'range' };
    }
    return { hero, list: { ...list, counts } };
  }, [orders, answer, counts, poll.active, poll.failed, lots, ready, workspace, page, status, group, language]);
}
