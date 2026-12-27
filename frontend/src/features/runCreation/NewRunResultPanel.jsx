import { useEffect, useId, useRef } from 'react';
import { Button, DetailRow, MoneyText, Timestamp } from '../../components/index.js';
import { sentences, useT } from '../../i18n/index.js';
import { NEW_RUN_MESSAGES } from './messages.js';


/** The reasons a result is not certain; the words are messages.js `uncertain.<REASON>`. */
const UNCERTAIN = Object.freeze(['NETWORK', 'TIMEOUT', 'ABORTED', 'UNREADABLE_RESPONSE', 'OUTCOME_UNCONFIRMED', 'IN_PROGRESS', 'UNRECOGNIZED', 'RECEIPT_NOT_FOUND', 'RECEIPT_UNREADABLE', 'RECEIPT_ACCOUNT_MISSING', 'RECEIPT_ACCOUNT_MISMATCH', 'RECEIPT_ACCOUNT_CONTRADICTS', 'RECOVERY_AUTH_REQUIRED', 'SERVER_UNAVAILABLE']);

/** The reasons a new run was refused; the words are messages.js `rejected.<CATEGORY>`. */
const REJECTED = Object.freeze(['BLOCKED', 'RUN_CLOSED', 'ACCOUNT_NOT_ACTIVE', 'KEY_CONFLICT', 'NOT_FOUND', 'INPUT', 'UNAVAILABLE_NOW', 'NOT_SENT']);

/** What the server said about the new run, exactly as given; a figure it did not give is not shown. Nothing is computed, and nothing about cash, positions or performance of the new run is said but the server's own starting cash. */
function CreatedRows({ run, nameOf }) {
  const t = useT(NEW_RUN_MESSAGES);
  return (
    <>
      <DetailRow label={t('dialog.closed')}>{nameOf(run.previousPaperRunId)}</DetailRow>
      <DetailRow label={t('row.new')}>{nameOf(run.paperRunId)}</DetailRow>
      {run.startedAt ? <DetailRow label={t('row.started')}><Timestamp value={run.startedAt} kind="datetime" /></DetailRow> : null}
      {run.startingCash ? <DetailRow label={t('row.capital')}><MoneyText value={run.startingCash} /></DetailRow> : null}
      {run.rulesVersion ? <DetailRow label={t('row.rules')}>{run.rulesVersion}</DetailRow> : null}
    </>
  );
}

/** What was asked, as the request states it: only which run was to be replaced. */
function AskedRows({ request, nameOf }) {
  const t = useT(NEW_RUN_MESSAGES);
  if (!request) return null;
  return <DetailRow label={t('row.toClose')}>{nameOf(request.currentPaperRunId)}</DetailRow>;
}

/** What the account's runs said when they were read without a receipt: a fact about the account, never the result of this request. */
function observationText(observation, t, nameOf) {
  const active = Number.isSafeInteger(observation.activeRunId) ? t('observation.active', { run: nameOf(observation.activeRunId) }) : t('observation.none');
  return t('observation', { active });
}

/**
 * What became of a "Mulai run baru" (organism; FigCraft s42 for the blocked state, and the states the design does not have), Batch 15c. It draws the state it is given (newRunController.getState()) and calls the callbacks it is given; it has no request, no store, no router,
 * no clock, no key and no arithmetic. It is NOT shown anywhere in the customer application: there is no customer result route. It exists for tests and for the development preview.
 *
 * Words it keeps to:
 *  - CREATED says the server confirmed a new run, that the old run is CLOSED and its history stays. It shows the figures the server gave (a start time, a starting cash "menurut server", a rules version) and no other: nothing about the cash, positions or performance of the new run is
 *    made up, and nothing is said to be deleted. (FigCraft's deleted-order count, released funds and reset fee do not exist in the contract.)
 *  - REJECTED says the new run was not started, only for a refusal the contract establishes. BLOCKED lists the server's own reasons in general words, with no count and no order number (RUN-11), and offers "Lihat order terbuka" (a navigation, not a check).
 *  - OUTCOME_UNCERTAIN says it is "belum pasti": the old run is neither still running nor replaced as far as this screen knows. What the account's runs say, read without a receipt, is shown as a fact about the account. Its one action is "Periksa status".
 *  - AUTH_REQUIRED says the sign-in ended before the request was processed. `unavailable` (the attempt is gone, for example after the session changed) says the status can not be checked from here and points to the portfolio: no key is made.
 *
 * Accessibility: the heading takes keyboard focus when the panel appears or its state changes (the control the user pressed is gone), except between OUTCOME_UNCERTAIN and RECOVERING, where the check button stays and keeps the focus. ONE live region (`role=status`, atomic)
 * holds the message and what changes when a check ends. While RECOVERING the check button is `aria-disabled` and `aria-busy`, NOT `disabled`, and its click does nothing. Every state is told in words: no meaning rests on colour alone.
 *
 * @param {object} props
 * @param {{ status: string, attempt: object | null, outcome: object | null, recoveries?: number } | null} props.runState
 * @param {(paperRunId: number) => string} [props.nameOf] the run's name ("Run 2", the account's own number); without it a run is just "Run", never its id
 * @param {boolean} [props.unavailable] the attempt of this context is gone (see newRunController `lostOnSessionChange`)
 * @param {boolean} [props.canRetry] whether the SAME intent may be sent again (the model says: a request that never left, a 503 that made nothing, a 401)
 * @param {() => void} [props.onRecover] "Periksa status"
 * @param {() => void} [props.onRetry] "Coba lagi" (same intent)
 * @param {() => void} [props.onClose] "Kembali"
 * @param {() => void} [props.onOpenOrders] "Lihat order terbuka" (BLOCKED) / "Buka Portofolio" (unavailable)
 * @param {string} [props.titleId] the id of the heading, for a dialog that is named by it (ModalFrame)
 */
export function NewRunResultPanel({ runState, nameOf = () => 'Run', unavailable = false, canRetry = false, onRecover, onRetry, onClose, onOpenOrders, titleId }) {
  const t = useT(NEW_RUN_MESSAGES);
  const id = useId();
  const heading = useRef(null);
  const previous = useRef(null);
  const status = unavailable ? 'UNAVAILABLE' : runState?.status ?? 'IDLE';
  const outcome = runState?.outcome ?? null;
  const request = runState?.attempt?.request ?? null;

  useEffect(() => {
    const before = previous.current;
    previous.current = status;
    const staysOnButton = (before === 'OUTCOME_UNCERTAIN' && status === 'RECOVERING') || (before === 'RECOVERING' && status === 'OUTCOME_UNCERTAIN');
    if (!staysOnButton) heading.current?.focus();
  }, [status]);

  const back = <Button variant="secondary" onClick={onClose}>{t('back')}</Button>;

  let title;
  let message;
  let detail = null; // inside the live region: what changes when a check ends, so a screen reader hears each new result
  let body = null;
  let actions;
  let warning = null;
  let note = null; // a neutral pointer, not a warning

  if (status === 'CREATED' && outcome?.run) {
    title = t('done.title');
    message = t('done.text', { old: nameOf(outcome.run.previousPaperRunId), new: nameOf(outcome.run.paperRunId) });
    detail = (
      <>
        {outcome.recovered ? <span className="block">{t('recovered')}</span> : null}
        {outcome.replayed ? <span className="block">{t('done.replayed')}</span> : null}
      </>
    );
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><CreatedRows run={outcome.run} nameOf={nameOf} /></dl>;
    note = t('done.note');
    actions = back;
  } else if (status === 'OUTCOME_UNCERTAIN') {
    title = t('unsure.title');
    message = t('unsure.text');
    detail = (
      <>
        <span className="block">{t(`uncertain.${UNCERTAIN.includes(outcome?.reason) ? outcome.reason : 'UNRECOGNIZED'}`)}</span>
        {outcome?.observation ? <span className="block">{observationText(outcome.observation, t, nameOf)}</span> : null}
        {outcome?.retryAfterSeconds ? <span className="block">{t('wait', { count: outcome.retryAfterSeconds })}</span> : null}
        {outcome?.recoveryAttempts ? <span className="block">{t('checked', { count: outcome.recoveryAttempts })}</span> : null}
      </>
    );
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AskedRows request={request} nameOf={nameOf} /></dl>;
    warning = t('unsure.warning');
    actions = (
      <>
        {back}
        <Button onClick={onRecover} aria-describedby={`${id}-warning`}>{t('check')}</Button>
      </>
    );
  } else if (status === 'RECOVERING') {
    title = t('checking.title');
    message = t('checking.text');
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AskedRows request={request} nameOf={nameOf} /></dl>;
    actions = (
      <>
        {back}
        <Button aria-disabled="true" aria-busy="true" className="!bg-action-disabled !text-ink-2 cursor-progress hover:!bg-action-disabled">{t('checkingButton')}</Button>
      </>
    );
  } else if (status === 'CREATING') {
    title = t('sending.title');
    message = t('sending.text');
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AskedRows request={request} nameOf={nameOf} /></dl>;
    actions = <Button aria-disabled="true" aria-busy="true" className="!bg-action-disabled !text-ink-2 cursor-progress hover:!bg-action-disabled">{t('starting')}</Button>;
  } else if (status === 'REJECTED') {
    title = t('rejected.title');
    message = sentences(t(REJECTED.includes(outcome?.category) ? `rejected.${outcome.category}` : 'rejected.other'), outcome?.recovered && t('recheck'));
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AskedRows request={request} nameOf={nameOf} /></dl>;
    actions = (
      <>
        {back}
        {outcome?.category === 'BLOCKED' ? <Button onClick={onOpenOrders}>{t('openOrders')}</Button> : null}
        {canRetry ? <Button onClick={onRetry}>{t('retry')}</Button> : null}
      </>
    );
  } else if (status === 'AUTH_REQUIRED') {
    title = t('login');
    message = t('login.text');
    actions = (
      <>
        {back}
        {canRetry ? <Button onClick={onRetry}>{t('retry')}</Button> : null}
      </>
    );
  } else if (status === 'UNAVAILABLE') {
    title = t('lost.title');
    message = t('lost.text');
    warning = t('lost.warning');
    actions = (
      <>
        {back}
        <Button onClick={onOpenOrders}>{t('openPortfolio')}</Button>
      </>
    );
  } else {
    return null; // IDLE, CONFIRMING (the dialog draws that), or a CREATED state without a run: nothing to say
  }

  return (
    <section aria-labelledby={titleId ?? `${id}-title`} aria-busy={status === 'RECOVERING' || status === 'CREATING' ? 'true' : undefined} className="flex w-full min-w-0 flex-col gap-4">
      <h2 ref={heading} id={titleId ?? `${id}-title`} tabIndex={-1} className="text-section text-ink outline-none">{title}</h2>
      <div role="status" aria-atomic="true" className="flex flex-col gap-1 text-body text-ink-2">
        <span className="block">{message}</span>
        {detail}
      </div>
      {body}
      {note ? <p className="text-label text-ink-2">{note}</p> : null}
      {warning ? <p id={`${id}-warning`} className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{warning}</p> : null}
      <div className="flex flex-wrap justify-end gap-3">{actions}</div>
    </section>
  );
}
