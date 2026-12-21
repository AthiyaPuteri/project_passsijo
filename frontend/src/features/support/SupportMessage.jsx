import { Timestamp } from '../../components/index.js';
import { cx } from '../../utils/cx.js';

/**
 * ONE message of a case. Who wrote it is said in WORDS ("Anda" or "Tim BIONS"), and also by a bar on the side, never by colour alone. The body is plain text: React escapes it (nothing is parsed as HTML, Markdown or a link;
 * there is no automatic link), line breaks are kept, a long unbroken string wraps, and `dir="auto"` with an isolated direction keeps text that runs right-to-left from reordering what is around it.
 *
 * @param {{ message: ReturnType<typeof import('./supportModel.js').describeMessages>[number] }} props
 */
export function SupportMessage({ message }) {
  return (
    <li className={cx('rounded-md border-l-4 px-4 py-3', message.fromCustomer ? 'border-primary bg-primary-soft/40' : 'border-ink-3 bg-bg')}>
      <article aria-label={`Pesan dari ${message.authorLabel}`} className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-2">
          <span className="font-bold text-ink">{message.authorLabel}</span>
          <Timestamp value={message.createdAt} className="text-ink-2" />
        </div>
        <p dir="auto" className="whitespace-pre-wrap text-body text-ink [overflow-wrap:anywhere] [unicode-bidi:isolate]">{message.body}</p>
      </article>
    </li>
  );
}
