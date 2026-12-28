import { useContext, useId, useState } from 'react';
import { BalanceToggle, Button, ChoiceGroup, EmptyState, ErrorState, FormField, Icon, InlineNotice, LoadingState, MoneyText, Reveal, StatusBadge, TextInput, Timestamp } from '../../components/index.js';
import { MoneyPrivacyContext } from '../../components/moneyPrivacy.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { formatInstant } from '../../utils/dates.js';
import { formatIDR } from '../../utils/money.js';
import { cx } from '../../utils/cx.js';
import { cashAfter, checkAmount, PRESETS, typedMoney } from './fundingModel.js';
import { FUNDING_MESSAGES } from './messages.js';
import { TransferReviewDialog } from './TransferReviewDialog.jsx';

/** White card of this page: radius 24, flat on the page background, 32px padding from 640px, 20px on a phone. */
function Card({ labelledBy, className, children }) {
  return (
    <section aria-labelledby={labelledBy} className={cx('min-w-0 rounded-card bg-panel p-5 sm:p-8', className)}>
      {children}
    </section>
  );
}

const CHIP = 'mo-control mo-tint focus-ring inline-flex min-h-11 items-center rounded-pill border border-line px-4 text-label font-bold text-ink hover:bg-bg disabled:cursor-not-allowed disabled:text-ink-3';

/**
 * "Dana virtual" (/app/funding), as presentation: the title, the account box, the form that moves funds, the cash balance, a few plain rules, and the history of the run. It draws what it is given; the reads are
 * useFundingPage.js's and the send is useTransfer.js's.
 *
 * @param {object} props
 * @param {{ name: string, detail: string } | null} props.hero
 * @param {object} props.balance a section: { status, data: cash | null, errorMessage?, retry? }
 * @param {object} props.list a section: { status, data: { rows, page, pageCount, total } | null, stale?, errorMessage?, retry? }
 * @param {boolean} props.canMove an active run is on screen
 * @param {boolean} props.noRun the account has no active run
 * @param {'TOP_UP' | 'WITHDRAW'} props.direction
 * @param {(direction: string) => void} props.onDirectionChange
 * @param {number} props.page
 * @param {(page: number) => void} props.onPageChange
 * @param {{ enabled: boolean, status: string, notice: object | null, retryInput: object | null, isChecking: boolean, canLetGo: boolean, send: (input: object) => Promise<{ ok: boolean }>, check: () => Promise<void>, letGo: () => Promise<void>, clear: () => void }} props.transfer `retryInput`: the transfer whose answer was lost; until that is settled the form is closed: the same one can be sent again or checked, and let go of once the server says that it never received it
 * @param {{ accountId: number, paperRunId: number } | null} props.target
 */
export function FundingPage({ hero, balance, list, canMove, noRun, direction, onDirectionChange, page, onPageChange, transfer, target }) {
  const t = useT(FUNDING_MESSAGES);
  const [round, setRound] = useState(0); // a new form after "Kirim ulang" went through: its amount is spent
  const sendAgain = async () => {
    if ((await transfer.send(transfer.retryInput)).ok) setRound((current) => current + 1);
  };
  return (
    <div className="flex flex-col gap-6">
      <header className="mt-2 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="text-page font-bold text-ink">{t('title')}</h1>
          <p className="mt-1 max-w-2xl text-body text-ink-2">{t('lead')}</p>
        </div>
        {hero ? (
          <div role="group" aria-label={t('account')} className="w-fit max-w-full rounded-md border border-ink-3 bg-panel px-4 py-2">
            <p className="text-body font-bold text-ink">{hero.name}</p>
            <p className="text-label text-ink-2">{hero.detail}</p>
          </div>
        ) : null}
      </header>

      {transfer.notice ? (
        <InlineNotice
          tone={transfer.notice.tone}
          onDismiss={transfer.status === 'sending' || transfer.retryInput ? undefined : transfer.clear}
          action={transfer.retryInput ? [
            { label: t('uncertain.retry'), onClick: sendAgain, disabled: transfer.isChecking },
            transfer.canLetGo ? { label: t('uncertain.letGo'), onClick: transfer.letGo, disabled: transfer.isChecking } : { label: t('uncertain.check'), onClick: transfer.check, disabled: transfer.isChecking },
          ] : undefined}
        >
          {transfer.retryInput ? <strong className="block">{`${t(`direction.${transfer.retryInput.direction}`)} ${formatIDR(transfer.retryInput.amount)}`}</strong> : null}
          {transfer.notice.text}
          {transfer.notice.requestId ? <span className="mt-1 block text-caption text-ink-3">{t('reference', { id: transfer.notice.requestId })}</span> : null}
        </InlineNotice>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-golden">
        <TransferForm key={round} balance={balance} canMove={canMove} noRun={noRun} direction={direction} onDirectionChange={onDirectionChange} transfer={transfer} target={target} account={hero ? `${hero.name} · ${hero.detail}` : null} />
        <div className="flex min-w-0 flex-col gap-6">
          <BalanceCard balance={balance} />
          <AboutCard />
        </div>
      </div>

      <HistoryCard list={list} page={page} onPageChange={onPageChange} />
    </div>
  );
}

function TransferForm({ balance, canMove, noRun, direction, onDirectionChange, transfer, target, account }) {
  const t = useT(FUNDING_MESSAGES);
  const titleId = useId();
  const afterId = useId();
  const [text, setText] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [shown, setShown] = useState(false); // a problem is shown once the customer has tried to send, or left the field with something typed
  const isMasked = useContext(MoneyPrivacyContext)?.hidden ?? false; // the sentences of the form do not tell a balance either
  const cash = balance.status === 'ready' ? balance.data : null;
  const check = checkAmount(text, direction, cash?.withdrawableCash ?? null);
  const sending = transfer.status === 'sending';
  const ready = transfer.enabled && canMove && cash !== null && target !== null && transfer.retryInput === null;
  const after = check.ok && cash ? cashAfter(cash.settledCash, direction, check.value) : null;
  const problem = shown && !check.ok ? t(isMasked && check.values ? 'error.INSUFFICIENT_FUNDS.plain' : check.key, check.values) : undefined;

  let blocked = null;
  if (!transfer.enabled) blocked = t('form.off');
  else if (noRun || (!canMove && balance.status !== 'loading')) blocked = t('form.noRun');
  else if (transfer.retryInput) blocked = t('form.unresolved');
  else if (cash === null) blocked = t('form.waiting');

  const review = (event) => {
    event.preventDefault();
    setShown(true);
    if (ready && check.ok && !sending) setReviewing(true);
  };
  const send = async () => {
    const outcome = await transfer.send({ accountId: target.accountId, paperRunId: target.paperRunId, direction, amount: check.value });
    setReviewing(false); // what became of it is said at the top of the page
    if (outcome.ok) {
      setText('');
      setShown(false);
    }
  };

  const changeDirection = (next) => {
    onDirectionChange(next);
    transfer.clear();
  };

  return (
    <Card labelledBy={titleId}>
      <div className="flex items-center gap-3">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-pill bg-primary-soft text-primary-ink"><Icon name="funds" /></span>
        <h2 id={titleId} className="text-section text-ink">{t('form.title')}</h2>
      </div>
      <form noValidate onSubmit={review} className="mt-6 flex flex-col gap-6">
        <ChoiceGroup
          legend={t('form.direction')}
          value={direction}
          onChange={changeDirection}
          options={['TOP_UP', 'WITHDRAW'].map((value) => ({ value, label: t(`direction.${value}`) }))}
        />
        <FormField label={t('form.amount')} hint={t('form.hint')} error={problem} more={Boolean(after) && !isMasked}>
          {(control) => (
            <TextInput
              {...control}
              name="amount"
              inputMode="decimal"
              autoComplete="off"
              value={text}
              disabled={!ready || sending}
              onChange={(event) => setText(event.target.value)}
              onBlur={() => setShown(text.trim() !== '')}
              aria-describedby={[control['aria-describedby'], after && !isMasked ? afterId : null].filter(Boolean).join(' ') || undefined}
            />
          )}
        </FormField>
        <div role="group" aria-label={t('form.presets')} className="-mt-2 flex flex-wrap gap-2">
          {PRESETS.map((value) => (
            <button key={value} type="button" className={CHIP} disabled={!ready || sending} onClick={() => { setText(value); setShown(true); }}>
              <span className="mo-face">{`Rp${value}`}</span>
            </button>
          ))}
          {direction === 'WITHDRAW' && cash ? (
            <button type="button" className={CHIP} disabled={!ready || sending || typedMoney(cash.withdrawableCash) === '' || cash.withdrawableCash === '0.00'} onClick={() => { setText(typedMoney(cash.withdrawableCash)); setShown(true); }}>
              <span className="mo-face">{t('form.all')}</span>
            </button>
          ) : null}
        </div>
        <p id={afterId} aria-live="polite" className="text-label text-ink-2 empty:hidden">{after && !isMasked ? t(`form.after.${direction}`, { after: formatIDR(after) }) : null}</p>
        {blocked ? <p role="status" className="rounded-md bg-bg px-4 py-3 text-label text-ink-2">{blocked}</p> : null}
        <Button type="submit" fullWidth disabled={!ready} loading={sending} loadingLabel={t('sending')}>
          {t(`review.${direction}`)}
        </Button>
      </form>
      {reviewing && ready && check.ok ? (
        <TransferReviewDialog direction={direction} amount={check.value} account={account} cash={cash.settledCash} after={after} sending={sending} onSend={send} onClose={() => setReviewing(false)} />
      ) : null}
    </Card>
  );
}

function BalanceCard({ balance }) {
  const t = useT(FUNDING_MESSAGES);
  const language = useLanguage();
  const titleId = useId();
  let body;
  if (balance.status === 'loading') body = <LoadingState embedded label={t('balance.loading')} shape="facts" rows={3} />;
  else if (balance.status === 'error') body = <ErrorState embedded title={t('balance.error')} message={balance.errorMessage} onRetry={balance.retry} retrying={balance.retrying} />;
  else if (balance.status === 'empty') body = <p className="text-body text-ink-2">{t('form.noRun')}</p>;
  else {
    const cash = balance.data;
    body = (
      <>
        <dl className="flex flex-col divide-y divide-line">
          {[
            ['balance.settled', cash.settledCash, true],
            ['balance.withdrawable', cash.withdrawableCash, false],
            ['balance.buyingPower', cash.buyingPower, false],
          ].map(([key, value, main]) => (
            <div key={key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-0">
              <dt className="text-label text-ink-2">{t(key)}</dt>
              <dd><MoneyText value={value} size={main ? 'secondary' : 'body'} className={main ? 'font-bold' : undefined} /></dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-caption text-ink-3">{t('balance.asOf', { time: formatInstant(cash.asOf, { language }) })}</p>
      </>
    );
  }
  return (
    <Card labelledBy={titleId}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-section text-ink">{t('balance.title')}</h2>
        <BalanceToggle />
      </div>
      <Reveal status={balance.status}>{body}</Reveal>
    </Card>
  );
}

function AboutCard() {
  const t = useT(FUNDING_MESSAGES);
  const titleId = useId();
  return (
    <Card labelledBy={titleId}>
      <h2 id={titleId} className="text-sub font-bold text-ink">{t('about.title')}</h2>
      <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-label text-ink-2">
        {['instant', 'limit', 'held', 'profit'].map((key) => <li key={key}>{t(`about.${key}`)}</li>)}
      </ul>
    </Card>
  );
}

function HistoryCard({ list, page, onPageChange }) {
  const t = useT(FUNDING_MESSAGES);
  const titleId = useId();
  let body;
  if (list.status === 'loading') body = <LoadingState embedded label={t('history.loading')} shape="text" rows={3} />;
  else if (list.status === 'error') body = <ErrorState embedded title={t('history.error')} message={list.errorMessage} onRetry={list.retry} retrying={list.retrying} />;
  else if (list.status === 'empty') body = <EmptyState embedded title={t('history.empty')} description={t('history.emptyText')} />;
  else {
    const { rows, pageCount } = list.data;
    body = (
      <>
        {list.stale ? <p role="status" className="mb-3 rounded-md bg-warning-soft px-4 py-2 text-label text-warning">{t('history.stale')}</p> : null}
        <ul aria-label={t('history.list')} className="mo-rows flex flex-col divide-y divide-line">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 first:pt-0 last:pb-0">
              <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden="true" className={cx('inline-flex size-10 shrink-0 items-center justify-center rounded-pill text-body font-bold', row.direction === 'TOP_UP' ? 'bg-gain-soft text-gain' : 'bg-bg text-ink-2')}>
                  {row.direction === 'TOP_UP' ? '+' : '−'}
                </span>
                <div className="min-w-0">
                  <p className="text-body font-bold text-ink">{row.kind}</p>
                  <p className="text-label text-ink-2">
                    <Timestamp value={row.at} />
                    {row.note ? <span>{` · ${row.note}`}</span> : null}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <MoneyText value={row.amount} signed className={row.failed ? 'text-ink-3 line-through' : undefined} />
                <StatusBadge tone={row.statusTone}>{row.statusText}</StatusBadge>
              </div>
            </li>
          ))}
        </ul>
        {pageCount > 1 ? (
          <nav aria-label={t('pager')} className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <Button variant="secondary" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>{t('previous')}</Button>
            <p className="text-label text-ink-2">{t('pageOf', { page, count: pageCount })}</p>
            <Button variant="secondary" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>{t('next')}</Button>
          </nav>
        ) : null}
      </>
    );
  }
  return (
    <Card labelledBy={titleId}>
      <h2 id={titleId} className="mb-4 text-section text-ink">{t('history.title')}</h2>
      <Reveal status={list.status}>{body}</Reveal>
    </Card>
  );
}
