import { StatusBadge, Timestamp } from '../../components/index.js';
import { StaffLink } from '../staff/StaffLink.jsx';
import { DOCUMENT_STATUS_TONES, accessWord, docStatusWord, typeWord, versionStatusWord } from './staffResearchModel.js';

/** One document of the list (FigCraft s72): the title (a link), the type and the access class in words, the status of the DOCUMENT and the newest version's state, the stocks and the creation time. No text of the PDF. */
export function DocumentRow({ document }) {
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-card bg-panel p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StaffLink to={`/staff/riset/${document.documentId}`} className="focus-ring inline-flex min-h-11 min-w-0 items-center rounded-sm px-1 text-label font-bold text-ink underline break-words">{document.title}</StaffLink>
        <StatusBadge tone={DOCUMENT_STATUS_TONES[document.status] ?? 'netral'}>{docStatusWord(document.status)}</StatusBadge>
      </div>
      <p className="min-w-0 break-words text-caption text-ink-2">{typeWord(document.documentType)} · {accessWord(document.accessClass)} · penerbit {document.publisher}</p>
      <p className="min-w-0 break-words text-caption text-ink-2">{document.latestVersion ? `Versi terbaru: ${document.latestVersion.versionNo} (${versionStatusWord(document.latestVersion.status)})` : 'Belum ada versi.'}{document.symbols.length > 0 ? ` · saham ${document.symbols.join(', ')}` : ''}</p>
      <p className="text-caption text-ink-2">Dibuat <Timestamp value={document.createdAt} /> · dokumen #{document.documentId}</p>
    </li>
  );
}
