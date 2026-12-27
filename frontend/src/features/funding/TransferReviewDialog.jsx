import { useId, useState } from 'react';
import { AgreeCheck, Button, DetailRow, ModalFrame, MoneyText } from '../../components/index.js';
import { useT } from '../../i18n/index.js';
import { formatIDR } from '../../utils/money.js';
import { FUNDING_MESSAGES } from './messages.js';

/**
 * The review of one top-up or withdrawal before it is sent (as OrderReviewDialog is for an order): what moves, from or to which run, and the cash after it. The send button works after the consent was ticked;
 * while it is being sent the dialog stays, also for Escape and the back button.
 *
 * @param {object} props
 * @param {'TOP_UP' | 'WITHDRAW'} props.direction
 * @param {string} props.amount server money
 * @param {string | null} props.account
 * @param {string} props.cash the available cash now
 * @param {string | null} props.after the available cash after it
 * @param {boolean} props.sending
 * @param {() => void} props.onSend
 * @param {() => void} props.onClose
 */
export function TransferReviewDialog({ direction, amount, account, cash, after, sending, onSend, onClose }) {
  const id = useId();
  const t = useT(FUNDING_MESSAGES);
  const [agreed, setAgreed] = useState(false);
  return (
    <ModalFrame labelledBy={`${id}-title`} describedBy={`${id}-text`} onClose={sending ? () => {} : onClose}>
      <div>
        <h2 id={`${id}-title`} tabIndex={-1} className="text-section text-ink outline-none">{t(`review.${direction}`)}</h2>
        <p id={`${id}-text`} role="status" className="mt-1 text-body text-ink-2">{t(sending ? 'review.sending' : 'review.text')}</p>
      </div>
      <dl className="flex flex-col gap-3 rounded-md bg-bg p-4 text-body sm:p-5">
        <DetailRow label={t('review.amount')}><MoneyText value={amount} isPrice className="font-bold" /></DetailRow>
        {account ? <DetailRow label={t(direction === 'TOP_UP' ? 'review.to' : 'review.from')}>{account}</DetailRow> : null}
        <DetailRow label={t('review.cashNow')}><MoneyText value={cash} /></DetailRow>
        {after ? <DetailRow label={t('review.cashAfter')}><MoneyText value={after} className="font-bold" /></DetailRow> : null}
      </dl>
      <AgreeCheck label={t(`agree.${direction}`, { amount: formatIDR(amount) })} checked={agreed} onChange={setAgreed} disabled={sending} />
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onClose} disabled={sending}>{t('review.change')}</Button>
        <Button onClick={onSend} disabled={!agreed} aria-describedby={agreed ? undefined : `${id}-agree`} loading={sending} loadingLabel={t('sending')}>{t(`submit.${direction}`)}</Button>
      </div>
      {agreed ? null : <p id={`${id}-agree`} className="text-caption text-ink-2">{t('agreeFirst')}</p>}
    </ModalFrame>
  );
}
