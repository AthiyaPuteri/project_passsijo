import { useEffect, useRef, useState } from 'react';
import { keepDraft, keptDraft } from '../../hooks/keptDrafts.js';
import { translate } from '../../i18n/translate.js';
import { checkImageFile, checkPdfFile, PDF_TYPE } from '../../utils/postContract.js';
import { describeUploadProblem } from './communityModel.js';
import { COMMUNITY_MESSAGES } from './messages.js';

/**
 * The one picture (or the one PDF) of a post that is being written or edited. A chosen file is uploaded at once (it is sent once; another choice or "Hapus" makes an older answer count for nothing), and the post then names
 * its file id. A post that is edited keeps its file unless the writer changes it.
 *
 * @param {object} options
 * @param {'pic' | 'pdf'} [options.kind] which of the two; also the start of its texts in messages.js
 * @param {object | null} options.original the post that is edited (with `image` and `files`), or null
 * @param {((file: File) => Promise<{ ok: boolean, answer?: { fileId: number }, error?: any }>) | undefined} options.onUpload
 * @param {(differs: boolean) => void} [options.onChange] the writer changed the picture: an older word about it no longer holds. `differs`: it is now another one than the post had
 * @param {string} [options.keepAs] the name the picture of a NEW post is kept under when the page is left (hooks/keptDrafts.js: memory only)
 * @param {string} [options.language] of what it says (src/i18n)
 */
export function usePicture({ kind = 'pic', original, onUpload, onChange, keepAs, language = 'id' }) {
  // kept: what the post had (nothing, for a new one) · removed: the edit takes it away · new: a chosen file, with its upload
  const [choice, setChoice] = useState(() => (keepAs && keptDraft(keepAs)) ?? { kind: 'kept' });
  const [problem, setProblem] = useState(null);
  const ticket = useRef(0);
  const current = (kind === 'pdf' ? original?.files.find((file) => file.type === PDF_TYPE) : original?.image) ?? null;

  useEffect(() => {
    if (keepAs) keepDraft(keepAs, choice.status === 'uploading' ? { ...choice, status: 'failed' } : choice); // nobody hears the answer of an upload that is left: it can be sent again
  }, [keepAs, choice]);

  const upload = async (file) => {
    const mine = ++ticket.current;
    setProblem(null);
    onChange?.(true);
    setChoice({ kind: 'new', file, status: 'uploading', fileId: null });
    const result = await onUpload(file);
    if (ticket.current !== mine) return; // chosen again or taken away meanwhile
    if (result.ok) setChoice({ kind: 'new', file, status: 'ready', fileId: result.answer.fileId });
    else {
      setChoice({ kind: 'new', file, status: 'failed', fileId: null });
      if (result.error) setProblem(describeUploadProblem(result.error, language)); // no error: the same upload was already on its way
    }
  };

  /** Back to what the post had ("Batal", which clears the draft too). */
  const reset = () => {
    ticket.current += 1;
    setProblem(null);
    setChoice({ kind: 'kept' });
  };

  return {
    kind,
    choice,
    current,
    problem,
    /** @param {File | undefined} file what the file picker gave */
    choose: (file) => {
      if (!file) return;
      const wrong = (kind === 'pdf' ? checkPdfFile : checkImageFile)(file, language);
      if (wrong) setProblem(wrong);
      else upload(file);
    },
    retry: () => (choice.kind === 'new' ? upload(choice.file) : undefined),
    remove: () => {
      ticket.current += 1;
      setProblem(null);
      onChange?.(current !== null);
      setChoice(current ? { kind: 'removed' } : { kind: 'kept' });
    },
    reset,
    /** The writer keeps the picture after all, or it was sent: the draft no longer counts as changed by it. */
    undo: () => {
      onChange?.(false);
      reset();
    },
    /** Why the post can not be sent yet, or null. */
    holdsBack: () => {
      if (choice.kind !== 'new' || choice.status === 'ready') return null;
      return translate(COMMUNITY_MESSAGES, language, `${kind}.${choice.status === 'uploading' ? 'wait' : 'notUploaded'}`);
    },
  };
}

/**
 * What the post sends about its files: nothing when they all stay as they were (the server keeps them), else the whole list, or the files that did not change would go. Only the writer edits, and the writer sees the file ids.
 * @param {object | null} original the post that is edited
 * @param {ReturnType<typeof usePicture>[]} fields
 */
export function filesToSend(original, fields) {
  const changed = fields.filter(({ choice }) => choice.kind === 'removed' || choice.status === 'ready');
  if (changed.length === 0) return {};
  const replaced = changed.map(({ current }) => current?.attachmentId);
  const kept = (original?.attachments ?? []).filter((file) => !replaced.includes(file.attachmentId) && file.status !== 'DELETED' && file.fileId !== null);
  return { attachments: [...kept.map((file) => file.fileId), ...changed.flatMap(({ choice }) => choice.fileId ?? [])] };
}
