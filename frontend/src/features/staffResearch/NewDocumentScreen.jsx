import { useState } from 'react';
import { InlineNotice } from '../../components/index.js';
import { StaffLink } from '../staff/StaffLink.jsx';
import { DocumentForm } from './DocumentForm.jsx';
import { RefusalAlert } from './ResearchParts.jsx';
import { EMPTY_DOCUMENT_DRAFT, UNCERTAIN_WORDS } from './staffResearchModel.js';
import { useResearchActions } from './useStaffResearchWrites.js';
import { canUseStaffResearch } from '../../utils/staffResearchPermissions.js';

export const NEW_HEADING_ID = 'staff-research-new-heading';

/**
 * Dokumen riset baru: the form, one POST per press, never repeated by the app. The draft lives here in memory only and goes with the session. After a CONFIRMED creation the person goes to the page of the new document (`onCreated`, from the route);
 * after a refusal the form and its draft stay; after an outcome that can not be established the draft stays and the only way on is to LOOK at the list (a document with the same title there is a hint, not a proof).
 * @param {{ user: object | null, onCreated: (documentId: number) => void }} props
 */
export function NewDocumentScreen({ user, onCreated }) {
  const [draft, setDraft] = useState(EMPTY_DOCUMENT_DRAFT);
  const act = useResearchActions();
  const allowed = canUseStaffResearch(user);
  const submit = async () => {
    const { outcome, data } = await act.createDocument(draft);
    if (outcome === 'success') onCreated(data.documentId);
  };
  return (
    <div className="flex flex-col gap-6">
      <div className="min-w-0">
        <StaffLink to="/staff/riset">← Kembali ke daftar dokumen</StaffLink>
        <h1 id={NEW_HEADING_ID} tabIndex={-1} className="mt-1 break-words text-page font-bold text-ink focus:outline-none">Dokumen riset baru</h1>
        <p className="mt-1 text-body text-ink-2">Dokumen dibuat sebagai Draf tanpa versi. Versi pertama dibuat dari PDF yang Anda unggah, di halaman dokumen.</p>
      </div>
      {act.notice?.kind === 'uncertain' ? <InlineNotice tone="uncertain" onDismiss={act.clearNotice}>{UNCERTAIN_WORDS.document} <StaffLink to="/staff/riset">Buka daftar dokumen</StaffLink></InlineNotice> : null}
      <RefusalAlert refusal={act.refusal?.kind === 'document' ? act.refusal : null} />
      <section className="flex min-w-0 flex-col gap-4 rounded-card bg-panel p-5 shadow-card sm:p-6">
        {allowed ? <DocumentForm draft={draft} onDraft={(patch) => { act.clearRefusal(); setDraft((now) => ({ ...now, ...patch })); }} problems={act.problems} disabled={act.running !== null} submitting={act.running === 'document'} submitLabel="Buat dokumen" onSubmit={submit} /> : <p className="text-body text-ink-2">Anda tidak lagi memiliki peran Penerbit riset, jadi dokumen tidak dapat dibuat.</p>}
      </section>
    </div>
  );
}
