import { StatusBadge, Timestamp } from '../../components/index.js';
import { StaffLink } from '../staff/StaffLink.jsx';
import { reasonWord, statusTone, statusWord } from './staffModerationModel.js';

/** One revision of the queue (FigCraft s65): what it is (post or reply, revision number, current or old), its status, how many open reports and why, the automated flags, the author's handle, how long it has waited, and the link to review it. No text of the post. */
export function QueueRow({ item }) {
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-card bg-panel p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StaffLink to={`/staff/moderasi/revisi/${item.postRevisionId}`}>{`Tinjau ${item.parentPostId === null ? 'postingan' : 'balasan'} #${item.postId}, revisi ${item.revisionNo}`}</StaffLink>
        <StatusBadge tone={statusTone(item.postStatus)}>{statusWord(item.postStatus)}</StatusBadge>
      </div>
      <p className="text-caption text-ink-2">{item.isCurrentRevision ? 'Revisi terbaru' : 'Revisi lama (sudah disunting penulis)'} · penulis @{item.authorHandle}</p>
      <p className="min-w-0 break-words text-label text-ink">
        {item.openReports > 0 ? `${item.openReports} laporan terbuka${item.reportReasons.length > 0 ? `: ${item.reportReasons.map(reasonWord).join(', ')}` : ''}.` : 'Tidak ada laporan terbuka.'}
        {item.flags.length > 0 ? ` Tanda otomatis: ${[...new Set(item.flags.map((flag) => reasonWord(flag.reasonCode)))].join(', ')}.` : ''}
      </p>
      <p className="text-caption text-ink-2">Menunggu sejak <Timestamp value={item.waitingSince} /></p>
    </li>
  );
}
