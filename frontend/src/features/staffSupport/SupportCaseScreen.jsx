import { useState } from 'react';
import { ResolveDialog } from './ResolveDialog.jsx';
import { CASE_HEADING_ID, SupportCasePage } from './SupportCasePage.jsx';
import { useSupportCase } from './useStaffSupportReads.js';
import { useCaseActions } from './useStaffSupportWrites.js';
import { caseActionsFor, canUseStaffSupport } from '../../utils/staffSupportPermissions.js';

/**
 * Detail kasus with its hooks: the case (one read, manual refresh) and its three writes (one explicit action each, one POST, never repeated by the app). The grants and the assignee are read from the profile and from the case on EVERY render, so a
 * grant that is taken away, or a case that someone else took, turns the actions into plain text and switches the confirmation off. The draft of the resolution note lives here (in memory only): it survives a closed dialog after an uncertain
 * outcome and goes away with the session.
 * @param {{ user: object | null, caseId: number }} props
 */
export function SupportCaseScreen({ user, caseId }) {
  const read = useSupportCase({ enabled: canUseStaffSupport(user), caseId });
  const act = useCaseActions({ caseId, onApplied: () => read.retry() });
  const [resolveOpen, setResolveOpen] = useState(false);
  const [note, setNote] = useState('');
  const gone = read.error?.status === 404; // nothing of an older answer is acted on once the server says the case is not this person's any more
  const access = read.data && !gone ? caseActionsFor(read.data, user) : null;

  const submitResolve = async () => {
    const outcome = await act.resolve({ note });
    if (outcome === 'success') {
      setResolveOpen(false);
      setNote('');
    } else if (outcome === 'uncertain') setResolveOpen(false);
  };
  const closeResolve = () => {
    if (act.running !== null) return;
    setResolveOpen(false);
    act.clearRefusal();
  };
  return (
    <>
      <SupportCasePage read={read} access={access} act={act} onOpenResolve={() => { act.clearNotice(); act.clearRefusal(); setResolveOpen(true); }} />
      {resolveOpen && read.data && !gone ? (
        <ResolveDialog
          caseNumber={read.data.caseNumber}
          note={note}
          onNoteChange={setNote}
          allowed={access?.canWork === true}
          submitting={act.running === 'resolve'}
          problem={act.problems.note}
          refusal={act.refusal?.action === 'resolve' ? act.refusal : null}
          onSubmit={submitResolve}
          onClose={closeResolve}
          onRefresh={() => { setResolveOpen(false); read.retry(); }}
          returnFocusId={CASE_HEADING_ID}
        />
      ) : null}
    </>
  );
}
