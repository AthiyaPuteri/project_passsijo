import { Timestamp } from '../../components/index.js';
import { CaseStatusBadge } from './CaseStatusBadge.jsx';
import { SupportLink } from './SupportLink.jsx';

/**
 * ONE case of the list (DERIVED: FigCraft s45 only draws the empty list). A link to the case page, with the case number, the status in words, the topic and the day it was opened. The subject is drawn as text
 * (React escapes it) and may be long: it wraps. It fetches nothing; the destination is built from the id of the case only.
 *
 * @param {{ item: ReturnType<typeof import('./supportModel.js').describeCase> }} props
 */
export function SupportCaseRow({ item }) {
  return (
    <li className="py-4">
      <article aria-label={`${item.number}: ${item.subject}`} className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-2">
          <span className="break-all">{item.number}</span>
          <CaseStatusBadge label={item.statusLabel} tone={item.statusTone} />
          <span>{item.categoryLabel}</span>
        </div>
        <h3 className="min-w-0 text-body font-bold text-ink [overflow-wrap:anywhere]">
          <SupportLink to={`/app/support/${item.id}`} aria-label={`Buka pertanyaan ${item.number}: ${item.subject}`}>{item.subject}</SupportLink>
        </h3>
        <p className="text-caption text-ink-2">
          Dibuka <Timestamp value={item.openedAt} className="text-ink-2" />
          {item.firstRespondedAt ? '' : item.ongoing ? ' · Belum ada balasan dari tim' : ''}
        </p>
      </article>
    </li>
  );
}
