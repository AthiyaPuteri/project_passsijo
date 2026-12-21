import { Button } from '../../components/index.js';
import { AREA, FIELD } from './ResearchParts.jsx';
import { AUTHOR_ROLES } from '../../utils/staffResearchContract.js';
import { AUTHOR_TYPE_WORDS, ROLE_WORDS } from './staffResearchModel.js';

/**
 * The authors of a version, chosen BY ID from the list the server gave (a free-text name is never used in its place): each row is an author (only ACTIVE ones can be picked), a role and the disclosure of conflicts of interest. Each author once and
 * exactly one LEAD are checked by the form before it sends anything and again by the server. Order is the order of the rows.
 * @param {{ rows: { authorId: number | null, role: string, conflictDisclosure: string }[], onRows: (rows: object[]) => void, authors: object[], disabled: boolean, problems?: string[] }} props
 */
export function AuthorPicker({ rows, onRows, authors, disabled, problems = [] }) {
  const active = authors.filter((author) => author.status === 'ACTIVE');
  const change = (index, patch) => onRows(rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-md border border-line p-4" aria-describedby={problems.length > 0 ? 'author-picker-problems' : undefined}>
      <legend className="px-1 text-label font-bold text-ink">Penulis versi (satu penulis utama)</legend>
      {rows.length === 0 ? <p className="text-body text-ink-2">Belum ada penulis. Tambahkan sedikitnya satu.</p> : null}
      {rows.map((row, index) => (
        <div key={index} className="flex min-w-0 flex-col gap-2 rounded-md bg-bg p-3">
          <label className="flex min-w-0 flex-col gap-1 text-label font-bold text-ink">
            Penulis {index + 1}
            <select value={row.authorId ?? ''} onChange={(event) => change(index, { authorId: event.target.value === '' ? null : Number(event.target.value) })} disabled={disabled} className={FIELD}>
              <option value="">Pilih penulis</option>
              {active.map((author) => <option key={author.authorId} value={author.authorId}>{`${author.displayName} (${AUTHOR_TYPE_WORDS[author.authorType]}, ID ${author.authorId})`}</option>)}
              {row.authorId !== null && !active.some((author) => author.authorId === row.authorId) ? <option value={row.authorId}>{`Penulis ID ${row.authorId} (tidak aktif atau tidak dikenal)`}</option> : null}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-label font-bold text-ink">
            Peran penulis {index + 1}
            <select value={row.role} onChange={(event) => change(index, { role: event.target.value })} disabled={disabled} className={FIELD}>
              {AUTHOR_ROLES.map((role) => <option key={role} value={role}>{ROLE_WORDS[role]}</option>)}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-label font-bold text-ink">
            Pengungkapan benturan kepentingan penulis {index + 1}
            <textarea rows={2} value={row.conflictDisclosure} onChange={(event) => change(index, { conflictDisclosure: event.target.value })} disabled={disabled} autoComplete="off" className={AREA.replace('min-h-28', 'min-h-16')} />
          </label>
          <div><Button variant="link" onClick={() => onRows(rows.filter((_, at) => at !== index))} disabled={disabled}>Hapus penulis {index + 1}</Button></div>
        </div>
      ))}
      <div><Button variant="secondary" onClick={() => onRows([...rows, { authorId: null, role: rows.length === 0 ? 'LEAD' : 'CO_AUTHOR', conflictDisclosure: '' }])} disabled={disabled || rows.length >= 10}>Tambah penulis ke versi</Button></div>
      {problems.length > 0 ? <ul id="author-picker-problems" role="alert" className="list-disc pl-5 text-label text-loss">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul> : null}
    </fieldset>
  );
}
