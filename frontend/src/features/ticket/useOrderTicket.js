import { useState } from 'react';
import { readRequestContext, useRequestContext } from '../../hooks/requestContext.js';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getPortfolioApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore.js';
import { buildReview } from './reviewModel.js';
import { evaluateTicket, groupDigits } from './ticketModel.js';

const initialForm = (key) => ({ key, side: 'BUY', priceText: '', lotsText: '' });

/**
 * The data and the form of the order ticket (Batch 13b): the adapter between Detail saham's reads, the pure rules (ticketModel.js) and the ticket that draws.
 *
 * Data: the instrument, the quote and the position are the ones Detail saham already read (`detail`, from useStockDetail): this hook asks for none of them again. The only read of its own is
 * GET /accounts/{id}/cash?paperRunId (the buying power of BUY), keyed by the account and run, with its own retry. Nothing is sent: no order, no reservation, no write of any kind.
 *
 * Form: local state only (no storage, no autosave, no store). It belongs to ONE context (login session, account, run, instrument): when any of them changes the form is a new empty one, derived in render
 * (so a value typed for another account, run or instrument is never shown, not even for one frame, and is discarded: A → B → A does not bring A's amounts back). Logging out unmounts the page and bumps the session, so a later login starts empty. Switching Beli / Jual
 * clears the fields: an amount typed for one side is not carried to the other.
 *
 * @param {object} args
 * @param {number} args.instrumentId
 * @param {object} args.detail what useStockDetail returned
 */
export function useOrderTicket({ instrumentId, detail }) {
  const portfolio = getPortfolioApi();
  const requestContext = useRequestContext();
  const authGeneration = useAuthStore((state) => state.generation);
  const accountId = useWorkspaceStore((state) => state.accountId);
  const runId = useWorkspaceStore((state) => state.runId);
  const workspaceKnown = accountId !== null && runId !== null;

  const key = `${authGeneration}:${accountId}:${runId}:${instrumentId}`;
  const [stored, setStored] = useState(() => initialForm(key));
  // A form of another context is not only hidden but DISCARDED (the documented way to reset state when an input changes: set it while rendering, so no frame ever shows the old one). Hiding it alone
  // would bring A's amounts back on A → B → A.
  if (stored.key !== key) setStored(initialForm(key));
  const form = stored.key === key ? stored : initialForm(key);

  const cash = useReadResource(({ signal }) => portfolio.getCash({ accountId, paperRunId: runId, signal }), { key: 'ticket:cash', context: requestContext, getContext: readRequestContext, enabled: workspaceKnown });

  const instrument = detail.instrument.status === 'ready' ? detail.instrument.data : null;
  const quote = detail.quote.status === 'ready' ? detail.quote.data : null;

  // The side's own figure. BUY: the contract's buying power (never the cash balance). SELL: the contract's sellable quantity (never the shares owned). A figure that is not known is "unknown", never zero.
  let funds;
  let sellable = { kind: 'unknown' };
  const buy = form.side === 'BUY';
  if (!workspaceKnown) {
    funds = detail.position.status === 'loading' ? { status: 'loading' } : { status: 'unavailable', message: 'Pilih akun dan periode simulasi untuk melihat angka ini.' };
  } else if (buy) {
    if (cash.hasLoaded) funds = { status: 'ready', kind: 'money', value: cash.data.buyingPower, stale: cash.isStale };
    else if (cash.error) funds = { status: 'error', message: 'Daya beli belum dapat dimuat.', retry: cash.refresh, retrying: cash.isLoading };
    else funds = { status: 'loading' };
  } else {
    const position = detail.position;
    if (position.status === 'ready') {
      sellable = { kind: 'known', value: position.data.sellableShares };
      funds = { status: 'ready', kind: 'text', value: `${groupDigits(String(position.data.sellableShares))} lembar` };
    } else if (position.status === 'none') {
      sellable = { kind: 'known', value: 0 };
      funds = { status: 'ready', kind: 'text', value: '0 lembar (tidak ada posisi)' };
    } else if (position.status === 'error') {
      funds = { status: 'error', message: 'Posisi Anda belum dapat dimuat.', retry: position.retry, retrying: position.retrying === true };
    } else if (position.status === 'unavailable') {
      funds = { status: 'unavailable', message: 'Pilih akun dan periode simulasi untuk melihat angka ini.' };
    } else {
      funds = { status: 'loading' };
    }
  }

  const evaluation = evaluateTicket({
    side: form.side,
    priceText: form.priceText,
    lotsText: form.lotsText,
    instrument,
    quote,
    sellable,
    fundsKnown: funds.status === 'ready',
    workspaceKnown,
  });

  const blocked = evaluation.tradability.state === 'blocked';
  const lotSize = instrument ? instrument.lotSize : null;
  const fieldsOpen = instrument !== null && !blocked;

  // The review is DERIVED on every render from the current form and data, never stored: it cannot outlive its context, side, price, quantity or figures. No dialog is opened from it yet (the ticket's review button is
  // disabled until the contract facts are verified); estimates stay null because the contract has no source for them (TKT-02).
  const review = buildReview({
    instrument,
    side: form.side,
    evaluation,
    funds: funds.status === 'ready' && funds.stale !== true ? { kind: funds.kind, value: funds.value } : null, // an older answer kept after a failed refresh is not a figure a review may rely on
    lastPrice: quote ? quote.lastPrice : null,
    estimates: null,
  });

  return {
    side: form.side,
    contextKey: key,
    review,
    onSideChange: (side) => setStored({ ...initialForm(key), side }),
    price: { text: form.priceText, onChange: (text) => setStored({ ...form, priceText: text }), error: evaluation.fieldErrors.price, reading: evaluation.priceReading, disabled: !fieldsOpen },
    lots: { text: form.lotsText, onChange: (text) => setStored({ ...form, lotsText: text }), error: evaluation.fieldErrors.lots, reading: evaluation.sharesReading, disabled: !fieldsOpen || lotSize === null },
    funds,
    requirements: evaluation.requirements,
    evaluation,
    notice: blocked ? evaluation.tradability.reason : null,
  };
}
