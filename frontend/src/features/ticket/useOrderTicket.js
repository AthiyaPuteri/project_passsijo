import { useState } from 'react';
import { useLeaveGuard } from '../../hooks/leaveGuard.js';
import { readRequestContext, useRequestContext } from '../../hooks/requestContext.js';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getOrderApi, getPortfolioApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { selectHidesBalances, usePreferencesStore } from '../../stores/usePreferencesStore.js';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore.js';
import { buildPlaceOrderRequest, fingerprintOf } from '../../utils/placeOrderContract.js';
import { describeEstimateFailure } from './estimateModel.js';
import { buildReview } from './reviewModel.js';
import { evaluateTicket, groupDigits, maxLotsOf, stepLotsText, stepPriceText } from './ticketModel.js';
import { useOrderSubmission } from './useOrderSubmission.js';
import { useLanguage } from '../../i18n/index.js';
import { sentences, translate } from '../../i18n/translate.js';
import { TICKET_MESSAGES } from './messages.js';

const initialForm = (key, side) => ({ key, side, priceText: '', lotsText: '' });
const NO_REVIEW = Object.freeze({ round: 0, mark: null, open: false, problem: null });
const NOT_SENT = 'notSent'; // kept as a key: the words are read in the language of the moment they are shown

/** What the ticket says about an order of this account and run that is not settled or not yet closed by the customer. */
function pendingText(state, say) {
  const order = say('pending.order', { label: state.attempt.label }).trim();
  // Batch 17b-PM: when the note of this order could not be kept in this tab, a reload would lose the handle on it. Say so (the order list of the server is then the place to look).
  const unprotected = state.attempt.reloadProtected === false && say('unprotected');
  if (state.status === 'SUBMITTING') return sentences(say('pending.sending', { order }), unprotected);
  if (state.status === 'OUTCOME_UNCERTAIN' || state.status === 'RECOVERING') return sentences(say('pending.unsure', { order }), unprotected);
  return say('pending.done', { order });
}

/**
 * The data, the form and the steps of the order ticket: the adapter between Detail saham's reads, the pure rules (ticketModel.js, estimateModel.js, reviewModel.js), the submission (useOrderSubmission.js) and what is drawn.
 *
 * Data: the instrument, the quote, today's limits and the position are the ones Detail saham already read (`detail`, from useStockDetail): this hook asks for none of them again. Its own reads are the cash of the account and
 * run (the buying power of BUY), and the server's ESTIMATE of one order, asked for when the customer opens the review and never while typing.
 *
 * Form: local state only (no storage, no autosave, no store). It belongs to ONE context (login session, account, run, instrument): when any of them changes the form is a new empty one, derived in render (so a value typed for
 * another account, run or instrument is never shown, not even for one frame, and is discarded: A → B → A does not bring A's amounts back). Switching Beli / Jual clears the fields.
 *
 * Max: "Maks. dana" (BUY) and "Maks. dimiliki" (SELL) write the most whole lots the side's own figure covers into the lots field, like typing it (ticketModel.maxLotsOf). BUY leaves the fees out, so the review may still ask for fewer.
 *
 * Review: it is about ONE exact request. Any change of a field ends it, so what is sent is always what was reviewed, with the server's figures for it. A refusal stays beside its field until that value changes.
 *
 * @param {object} args
 * @param {number} args.instrumentId
 * @param {object} args.detail what useStockDetail returned
 * @param {'BUY' | 'SELL'} [args.initialSide] the side an empty form starts with ("Jual" of the Portofolio opens the page with SELL)
 */
export function useOrderTicket({ instrumentId, detail, initialSide = 'BUY' }) {
  const portfolio = getPortfolioApi();
  const orders = getOrderApi();
  const requestContext = useRequestContext();
  const language = useLanguage();
  const say = (key, values) => translate(TICKET_MESSAGES, language, key, values);
  const authGeneration = useAuthStore((state) => state.generation);
  const accountId = useWorkspaceStore((state) => state.accountId);
  const runId = useWorkspaceStore((state) => state.runId);
  const workspaceKnown = accountId !== null && runId !== null;

  const key = `${authGeneration}:${accountId}:${runId}:${instrumentId}`;
  const [stored, setStored] = useState(() => initialForm(key, initialSide));
  const [asked, setAsked] = useState(NO_REVIEW); // the review the customer opened: `mark` is the exact request, `round` makes every opening a new question
  const [resultOpen, setResultOpen] = useState(false);
  // A form of another context is not only hidden but DISCARDED (the documented way to reset state when an input changes: set it while rendering, so no frame ever shows the old one). Hiding it alone
  // would bring A's amounts back on A → B → A.
  if (stored.key !== key) {
    setStored(initialForm(key, initialSide));
    setAsked((previous) => ({ ...NO_REVIEW, round: previous.round }));
    setResultOpen(false);
  }
  const form = stored.key === key ? stored : initialForm(key, initialSide);
  const change = (next) => {
    setStored(next);
    setAsked((previous) => ({ ...NO_REVIEW, round: previous.round }));
  };

  const cash = useReadResource(({ signal }) => portfolio.getCash({ accountId, paperRunId: runId, signal }), { key: 'ticket:cash', context: requestContext, getContext: readRequestContext, enabled: workspaceKnown });
  const submission = useOrderSubmission({ onSettled: () => { cash.refresh(); detail.refreshHoldings(); } });
  const isSending = submission.state.status === 'SUBMITTING';
  useLeaveGuard(isSending ? 'sending' : null);

  const instrument = detail.instrument.status === 'ready' ? detail.instrument.data : null;
  const quote = detail.quote.status === 'ready' ? detail.quote.data : null;
  const isMasked = usePreferencesStore(selectHidesBalances); // the eye button: the sentences of the ticket do not tell the buying power either

  // The side's own figure. BUY: the contract's buying power (never the cash balance). SELL: the contract's sellable quantity (never the shares owned). A figure that is not known is "unknown", never zero.
  let funds;
  let sellable = { kind: 'unknown' };
  const buy = form.side === 'BUY';
  if (!workspaceKnown) {
    funds = detail.position.status === 'loading' ? { status: 'loading' } : { status: 'unavailable', message: say('funds.pick') };
  } else if (buy) {
    if (cash.hasLoaded) funds = { status: 'ready', kind: 'money', value: cash.data.buyingPower, stale: cash.isStale };
    else if (cash.error) funds = { status: 'error', message: say('funds.cashError'), retry: cash.refresh, retrying: cash.isLoading };
    else funds = { status: 'loading' };
  } else {
    const position = detail.position;
    if (position.status === 'ready') {
      sellable = { kind: 'known', value: position.data.sellableShares };
      funds = { status: 'ready', kind: 'text', value: say('shares', { count: groupDigits(String(position.data.sellableShares)) }) };
    } else if (position.status === 'none') {
      sellable = { kind: 'known', value: 0 };
      funds = { status: 'ready', kind: 'text', value: say('funds.none') };
    } else if (position.status === 'error') {
      funds = { status: 'error', message: say('funds.positionError'), retry: position.retry, retrying: position.retrying === true };
    } else if (position.status === 'unavailable') {
      funds = { status: 'unavailable', message: say('funds.pick') };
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
    fundsKnown: funds.status !== 'error' && funds.status !== 'unavailable', // still loading is not a problem to report
    workspaceKnown,
    today: detail.reference.today,
    language,
  });

  const built = evaluation.reviewEligible ? buildPlaceOrderRequest({ accountId, paperRunId: runId, instrumentId, side: form.side, price: evaluation.price.price, shares: evaluation.shares }) : null;
  const request = built?.ok ? built.request : null;
  const reviewed = request !== null && stored.key === key && asked.mark === fingerprintOf(request); // the form still holds exactly what was asked about
  const answer = useReadResource(({ signal }) => orders.estimateOrder({ request, signal }), { key: `ticket:estimate:${asked.round}`, context: requestContext, getContext: readRequestContext, enabled: reviewed });

  let estimate = { status: 'loading' };
  if (reviewed && !answer.isLoading) {
    if (answer.error) {
      const failure = describeEstimateFailure(answer.error, language, isMasked);
      estimate = { status: failure.kind, message: failure.message, field: failure.field ?? null };
    } else if (answer.hasLoaded) estimate = { status: 'ready', data: answer.data };
  }
  const refusal = reviewed && estimate.status === 'refused' ? estimate : null;

  const blocked = evaluation.tradability.state === 'blocked';
  const lotSize = instrument ? instrument.lotSize : null;
  const fieldsOpen = instrument !== null && !blocked;
  // "Maks. dana" / "Maks. dimiliki": the most whole lots the side's own figure covers, from figures this hook already has (no extra read). BUY needs a valid limit price and a buying power that is not an older
  // answer kept after a failed refresh; the fees are not in it (the server's estimate at review checks them).
  const most = maxLotsOf({
    side: form.side,
    price: evaluation.price.state === 'valid' && evaluation.fieldErrors.price === null ? evaluation.price.price : null,
    lotSize,
    buyingPower: buy && funds.status === 'ready' && funds.stale !== true ? funds.value : null,
    sellable,
  });

  const model = reviewed
    ? buildReview({
      instrument,
      request,
      lots: evaluation.lots.lots,
      funds: funds.status === 'ready' && funds.stale !== true ? { kind: funds.kind, value: funds.value } : null, // an older answer kept after a failed refresh is not a figure a review may show
      lastPrice: quote ? quote.lastPrice : null,
      isPriceOld: detail.quote.isOld === true,
      account: detail.account,
      estimate,
      language,
    })
    : null;

  const stepsOf = (field, textAt) => [{ icon: 'minus', label: say(`step.${field}.down`), text: textAt(-1) }, { icon: 'add', label: say(`step.${field}.up`), text: textAt(1) }];

  return {
    side: form.side,
    contextKey: key,
    onSideChange: (side) => change(initialForm(key, side)),
    price: { text: form.priceText, onChange: (text) => change({ ...form, priceText: text }), error: evaluation.fieldErrors.price ?? (refusal?.field === 'price' ? refusal.message : null), hint: evaluation.priceHint, disabled: !fieldsOpen,
      steps: stepsOf('price', (direction) => stepPriceText({ text: form.priceText, steps: instrument?.priceSteps ?? null, lastPrice: quote?.lastPrice ?? null, direction })) },
    lots: { text: form.lotsText, onChange: (text) => change({ ...form, lotsText: text }), error: evaluation.fieldErrors.lots ?? (refusal?.field === 'lots' ? refusal.message : null), reading: evaluation.sharesReading, disabled: !fieldsOpen || lotSize === null,
      steps: stepsOf('lots', (direction) => stepLotsText({ text: form.lotsText, direction })) },
    funds,
    max: fieldsOpen && lotSize !== null
      ? {
        label: say(buy ? 'max.buy' : 'max.sell'),
        note: say(`max.${buy ? 'buy' : 'sell'}.${isMasked && buy && most.state === 'ready' ? 'hidden' : most.state}`, { lots: most.state === 'ready' ? groupDigits(most.lots) : '' }),
        available: most.state === 'ready',
        onPick: () => {
          if (most.state === 'ready') change({ ...form, lotsText: most.lots });
        },
      }
      : null,
    figures: reviewed && estimate.status === 'ready' ? { value: estimate.data.grossValue, fees: estimate.data.estimatedFees } : null,
    requirements: evaluation.requirements,
    notes: evaluation.notes,
    notice: blocked ? evaluation.tradability.reason : refusal?.field === null ? refusal.message : null,
    // An order that was noted before and EXPIRED on this device: it is not restored and nothing is sent for it; the customer is pointed at the order list of the server (the contract does not say how long the server keeps a receipt).
    expiredNote: submission.note ? { message: say('expired', { label: submission.note.label ? ` ${submission.note.label}` : '' }), onDismiss: submission.dismissNote } : null,
    pending: submission.idle ? null : { message: pendingText(submission.state, say), onOpen: () => setResultOpen(true) },
    review: {
      available: request !== null && submission.idle && submission.enabled,
      gated: !submission.enabled, // VITE_ENABLE_ORDER_SUBMISSION is off: no review, no send (Batch 17b-PM)
      open: reviewed && asked.open,
      onOpen: () => {
        if (!submission.enabled) return;
        if (detail.quote.isOld) detail.quote.retry(); // the page may have been open for a while: the review starts with a fresh price, like the phone's
        setAsked((previous) => ({ round: previous.round + 1, mark: fingerprintOf(request), open: true, problem: null }));
      },
      onClose: () => setAsked((previous) => ({ ...previous, open: false, problem: null })),
      onRetry: answer.refresh,
      onRefreshPrice: detail.quote.retry,
      isRefreshingPrice: detail.quote.retrying === true,
      hasRefreshFailed: detail.quote.stale === true,
      onSend: () => {
        if (!model?.confirmable) return;
        if (submission.submit(request, instrument.symbol)) {
          setAsked((previous) => ({ ...previous, open: false, problem: null }));
          setResultOpen(true);
        } else {
          setAsked((previous) => ({ ...previous, problem: NOT_SENT }));
        }
      },
      problem: asked.problem === NOT_SENT ? say(NOT_SENT) : asked.problem,
      model,
    },
    result: {
      open: resultOpen && !submission.idle,
      state: submission.state,
      canRetry: submission.canRetry,
      canAbandon: submission.canAbandon,
      onRecover: submission.recover,
      onRetry: submission.retry,
      onAbandon: () => {
        setResultOpen(false);
        submission.abandon();
      },
      // Closing a settled result ends the attempt; closing an unclear one only hides it (the ticket keeps the way back to it). While the order is being sent it stays, also for the back button.
      onClose: () => {
        if (isSending) return;
        const accepted = submission.state.status === 'ACCEPTED';
        setResultOpen(false);
        if (submission.dismiss() && accepted) change(initialForm(key, form.side));
      },
    },
  };
}
