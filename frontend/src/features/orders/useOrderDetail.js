import { useMemo } from 'react';
import { readRequestContext, useRequestContext } from '../../hooks/requestContext.js';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getMarketApi, getOrderApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { useWorkspaceAccount } from '../market/useWorkspaceAccount.js';
import { buildEvents, buildFills, buildFillTotals, buildFunds } from './orderDetailModel.js';
import { useLanguage } from '../../i18n/index.js';
import { shouldPollOrder } from './orderPolling.js';
import { usePolledValue } from './usePolledValue.js';

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;
const isMissing = (error) => error?.status === 404;

/**
 * The data of the order detail (Batch 11b):
 *
 *   GET /orders/{orderId}          the order with what it holds, its fills and its history (schema OrderDetail); a part the answer does not carry is "not available"
 *   GET /instruments/{id}          its lot size (an order carries shares only); without it the quantity is shown in shares, and that is not an error
 *
 * The read is keyed by the order AND by the request context (session, workspace, account, run), and the request carries no account or run: the order says which it belongs to, and the screen
 * shows it ONLY when that is the account and run on screen. An order of another account or run is "not found" (the same words as an order that does not exist: nothing of it is shown, not
 * even that it exists). An answer for another order is refused by the service. No account or no run means NO request. Going from order X to order Y, or changing the account or run,
 * aborts the read and clears it. No timer, no cache, no write, no cancellation.
 *
 * POLLING (Batch 11c): while the order is not finished (anything but FILLED, CANCELED, REJECTED, EXPIRED; UNKNOWN is not finished) and is the account and run on screen, ONE poller reads THIS order
 * again (the existing poller, hooks/usePolling.js). Every answer is checked like the first one (the service refuses another order; the account and run are compared here), so a poll can never bring in an
 * order of another context: it would turn the screen into "not found". The poller stops by itself at a finished order, when the order is not found, when the screen goes (unmount, logout, another order,
 * another account or run). A failed poll keeps the last answer and says it may be out of date (`stale`); nothing is changed by guessing (no optimistic status, no event made up from a status change).
 *
 * @param {number} orderId a valid id (the route has checked it)
 */
export function useOrderDetail(orderId, { reconcile } = {}) {
  const orderApi = getOrderApi();
  const marketApi = getMarketApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const requestContext = useRequestContext();
  const workspace = useWorkspaceAccount();
  const { accountId, runId, ready } = workspace;

  const readOrder = ({ signal }) => orderApi.getOrder({ orderId, signal });
  const order = useReadResource(readOrder, { key: `orders:detail:${orderId}`, context: requestContext, getContext: readRequestContext, enabled: ready });
  const language = useLanguage();
  const belongsHere = (value) => value.accountId === accountId && value.paperRunId === runId;
  const poll = usePolledValue({
    task: readOrder,
    enabled: ready && order.hasLoaded && belongsHere(order.data) && shouldPollOrder(order.data.status),
    done: (value) => !shouldPollOrder(value.status) || !belongsHere(value),
    key: `orders:detail:${orderId}`,
    context: requestContext,
    getContext: readRequestContext,
  });
  const read = poll.value ?? (order.hasLoaded ? order.data : null); // the newest answer for THIS order in THIS context, else the first read
  const current = read !== null && reconcile ? reconcile(read) : read; // a reading older than what a confirmed action of the page already showed is not shown
  const inContext = current !== null && belongsHere(current);
  const instrumentId = order.hasLoaded ? order.data.instrumentId : 0;
  const lot = useReadResource(({ signal }) => marketApi.getInstrument({ instrumentId, signal }), { key: `orders:lot:${instrumentId}`, enabled: inContext, context: authContext, getContext: authContextNow });

  return useMemo(() => {
    if (!ready) {
      if (workspace.accountsStatus === 'error') return { status: 'error', error: new Error('accounts'), retry: workspace.retryAccounts };
      if (workspace.accountsStatus === 'loading') return { status: 'loading' };
      return { status: 'unavailable', reason: workspace.accountId === null ? 'noAccount' : 'noRun' };
    }
    if (order.error && !order.hasLoaded) {
      if (isMissing(order.error)) return { status: 'notFound' };
      return { status: 'error', error: order.error, retry: order.refresh, retrying: order.isLoading };
    }
    if (!order.hasLoaded) return { status: 'loading' };
    const value = current;
    if (!inContext) return { status: 'notFound' }; // another account or run: nothing of it is shown
    return {
      status: 'ready',
      stale: order.isStale || poll.failed,
      polling: poll.active && !poll.failed,
      refresh: () => { poll.clear(); return order.refresh(); },
      data: {
        order: {
          id: value.orderId,
          side: value.side,
          symbol: value.symbol,
          status: value.status,
          quantity: value.quantity,
          lotSize: lot.hasLoaded ? lot.data.lotSize : null,
          limitPrice: value.limitPrice,
          filledQuantity: value.filledQuantity,
          version: value.version,
          orderType: value.orderType,
          timeInForce: value.timeInForce,
          submittedAt: value.placedAt,
          expiresAt: value.expiresAt,
          source: value, // the order as the API gave it, for an action of the page (a cancel is drafted from it)
        },
        funds: buildFunds(value),
        fills: buildFills(value.fills),
        totals: buildFillTotals(value),
        events: buildEvents(value.events, language),
      },
    };
  }, [order, current, poll, lot, ready, inContext, workspace, language]); // `reconcile` reaches the result through `current`
}
