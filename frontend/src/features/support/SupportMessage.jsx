import { Timestamp } from '../../components/index.js';
import { useT } from '../../i18n/index.js';
import { cx } from '../../utils/cx.js';
import { SUPPORT_MESSAGES } from './messages.js';

/**
 * ONE message of a case. Who wrote it is said in WORDS ("Anda" or "Tim BIONS"), never by colour alone. The body is plain text: React escapes it (nothing is parsed as HTML, Markdown or a link;
 * there is no automatic link), line breaks are kept, a long unbroken string wraps, and `dir="auto"` with an isolated direction keeps text that runs right-to-left from reordering what is around it.
 *
 * @param {{ message: ReturnType<typeof import('./supportModel.js').describeMessages>[number] }} props
 */
export function SupportMessage({ message }) {
  const t = useT(SUPPORT_MESSAGES);
  return (
    <li className={cx('rounded-md px-4 py-3', message.fromCustomer ? 'bg-primary-soft/40' : 'bg-bg')}>
      <article aria-label={t('message.from', { who: message.authorLabel })} className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-2">
          <span className="font-bold text-ink">{message.authorLabel}</span>
          <Timestamp value={message.createdAt} className="text-ink-2" />
        </div>
        <p dir="auto" className="whitespace-pre-wrap text-body text-ink [overflow-wrap:anywhere] [unicode-bidi:isolate]">{message.body}</p>
      </article>
    </li>
  );
}
