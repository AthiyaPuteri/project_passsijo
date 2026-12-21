import { useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { REVISION_HEADING_ID, RevisionPage } from './RevisionPage.jsx';
import { useModerationRevision } from './useStaffModerationReads.js';
import { useModerationActions } from './useStaffModerationWrites.js';
import { useAttachmentDownload } from './useAttachmentDownload.js';
import { ACTION_WORDS, checkDecisionDraft, describeConsequences, DESTRUCTIVE_ACTIONS, EMPTY_DRAFT, revisionStamp, scopeWord, statusWord } from './staffModerationModel.js';
import { decisionsFor, canUseStaffModeration } from '../../utils/staffModerationPermissions.js';

/**
 * Tinjau revisi with its hooks: the revision (one read, manual refresh), the attachment download, and the decision (one explicit action, one POST, never repeated by the app). The grant is read from the profile on EVERY render, so a grant
 * that is taken away turns the form into plain text and switches the confirmation off. The draft (choice, reason, restriction) lives here in memory only: it survives a closed dialog after a refusal or an uncertain outcome and goes away with
 * the session and with the revision (the route keys this screen). A confirmation is opened on a STAMP of what the moderator looked at (status, current revision, reports, decisions): when a re-read changes it, the confirmation can no longer send,
 * and a decision that is no longer possible is dropped from the draft, so a new explicit choice and a new confirmation are needed.
 * @param {{ user: object | null, postRevisionId: number }} props
 */
export function RevisionScreen({ user, postRevisionId }) {
  const allowed = canUseStaffModeration(user);
  const read = useModerationRevision({ enabled: allowed, postRevisionId });
  const act = useModerationActions({ onApplied: () => read.retry() });
  const download = useAttachmentDownload({ postRevisionId, reload: read.retry });
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [problems, setProblems] = useState({});
  const [confirm, setConfirm] = useState(null); // { stamp, draft } the draft as it was when the dialog was opened
  const gone = read.error?.status === 404;
  const revision = read.data && !gone ? read.data : null;
  const available = revision ? decisionsFor(revision).find((item) => item.action === draft.action)?.available === true : false;
  const effective = available ? draft : { ...draft, action: null };

  const review = () => {
    const found = checkDecisionDraft(effective);
    setProblems(found);
    if (Object.keys(found).length > 0) return;
    act.clearNotice();
    act.clearRefusal();
    setConfirm({ stamp: revisionStamp(revision), draft: effective });
  };
  const send = async () => {
    const { draft: asked } = confirm;
    const outcome = await act.decide({ postRevisionId, action: asked.action, reason: asked.reason, ...(asked.reportId === '' ? {} : { reportId: Number(asked.reportId) }), scope: asked.scope, durationDays: asked.days });
    if (outcome === 'success') {
      setConfirm(null);
      setDraft(EMPTY_DRAFT);
    } else if (outcome === 'uncertain') setConfirm(null);
  };
  const close = () => {
    if (act.running !== null) return;
    setConfirm(null);
    act.clearRefusal();
  };
  const still = confirm && revision ? confirm.stamp === revisionStamp(revision) && decisionsFor(revision).find((item) => item.action === confirm.draft.action)?.available === true : false;
  const asked = confirm?.draft;
  return (
    <>
      <RevisionPage
        read={read}
        act={act}
        download={download}
        draft={effective}
        onDraft={(patch) => { setProblems({}); setDraft((now) => ({ ...now, ...patch })); }}
        problems={problems}
        canDecide={allowed}
        onReview={review}
        showRefusal={confirm === null}
      />
      {confirm && revision ? (
        <ConfirmDialog
          title={`Konfirmasi: ${ACTION_WORDS[asked.action].label}`}
          description={`Keputusan ini dicatat atas nama Anda untuk revisi ${revision.revisionNo} dari postingan #${revision.postId}. Periksa sasarannya sebelum mengonfirmasi.`}
          facts={[
            { label: revision.post.parentPostId === null ? 'Postingan' : 'Balasan', value: `#${revision.postId}` },
            { label: 'Revisi yang diputuskan', value: `nomor ${revision.revisionNo} dari ${revision.post.currentRevisionNo} (ID revisi ${revision.postRevisionId})` },
            { label: 'Status postingan sekarang', value: statusWord(revision.post.status) },
            { label: 'Penulis', value: `@${revision.author.handle} (ID ${revision.author.userId})` },
            ...(asked.action === 'RESTRICT' ? [{ label: 'Yang dibatasi', value: scopeWord(asked.scope) }] : []),
          ]}
          consequences={describeConsequences(asked, revision)}
          reason={asked.reason.trim()}
          reasonLabel="Alasan yang dikirim"
          confirmLabel={ACTION_WORDS[asked.action].confirm}
          destructive={DESTRUCTIVE_ACTIONS.includes(asked.action)}
          allowed={allowed && still}
          notAllowedText={allowed ? 'Keadaan revisi berubah sejak Anda membuka konfirmasi ini, atau keputusan ini tidak lagi mungkin. Tutup dialog ini, tinjau keadaan terbaru, dan konfirmasi lagi.' : 'Anda tidak lagi memiliki peran Moderator. Tutup dialog ini.'}
          submitting={act.running === 'decide'}
          refusal={act.refusal?.kind === 'decide' ? act.refusal : null}
          onConfirm={send}
          onClose={close}
          onRefresh={() => { setConfirm(null); act.clearRefusal(); read.retry(); }}
          returnFocusId={REVISION_HEADING_ID}
        />
      ) : null}
    </>
  );
}
