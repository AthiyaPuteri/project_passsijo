import { StatusBadge, Timestamp } from '../../components/index.js';
import { StaffLink } from '../staff/StaffLink.jsx';
import { CATEGORY_WORDS, PRIORITY_WORDS, STATUS_TONES, STATUS_WORDS } from './staffSupportModel.js';

/** One case of the queue (FigCraft s69): the number (a link to the case), the subject, the category, the status, the priority and the answer deadline the server reports, and who has it. No message text, no internal note: the list has none. */
export function CaseRow({ supportCase }) {
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-card bg-panel p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StaffLink to={`/staff/dukungan/${supportCase.caseId}`}>{`Kasus ${supportCase.caseNumber}`}</StaffLink>
        <StatusBadge tone={STATUS_TONES[supportCase.status]}>{STATUS_WORDS[supportCase.status]}</StatusBadge>
      </div>
      <p className="min-w-0 break-words text-body font-bold text-ink">{supportCase.subject}</p>
      <p className="text-caption text-ink-2">{CATEGORY_WORDS[supportCase.category]} · Prioritas {PRIORITY_WORDS[supportCase.priority]}</p>
      <p className="text-caption text-ink-2">Jawaban pertama paling lambat <Timestamp value={supportCase.firstResponseDueAt} placeholder="tidak ditetapkan" />. {supportCase.assignedTo ? `Ditugaskan kepada ${supportCase.assignedTo.username}.` : 'Belum ada petugas.'}</p>
    </li>
  );
}
