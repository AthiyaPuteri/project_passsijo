import { useEffect, useId, useRef } from 'react';
import { Button } from '../../components/index.js';
import { checkReplyInput, toReplyInput } from '../../utils/postContract.js';
import { describeWritingProblem } from './communityModel.js';
import { useDraft } from './useDraft.js';
import { BodyField, DisclosureField, DraftProblems } from './writingParts.jsx';

const FIELDS = ['body', 'conflictDisclosure'];

/**
 * Answer a post, or change one of my replies. A reply has a text and the interest of the writer, nothing else.
 *
 * @param {object} props
 * @param {object | null} props.reply the reply that is edited; null for a new one
 * @param {boolean} props.saving
 * @param {(body: object, from: object | null) => Promise<object>} props.onSend see useDraft
 * @param {() => void} [props.onCancel] closes the form of an edit
 */
export function ReplyForm({ reply, saving, onSend, onCancel }) {
  const isEdit = reply !== null;
  const form = useRef(null);
  const draft = useDraft({ form, original: reply, toInput: toReplyInput, check: checkReplyInput, fields: FIELDS, describe: (error) => describeWritingProblem(error, isEdit ? 'edit' : 'reply'), onSend });
  const titleId = useId();
  const heading = useRef(null);
  useEffect(() => {
    if (isEdit) heading.current.focus();
  }, [isEdit]);
  const submit = (event) => {
    event.preventDefault();
    if (!saving) draft.submit();
  };
  return (
    <form ref={form} noValidate aria-labelledby={titleId} onSubmit={submit} className="flex min-w-0 max-w-col-major flex-col gap-5">
      <h3 id={titleId} ref={heading} tabIndex={-1} className="text-sub font-bold text-ink outline-none">{isEdit ? 'Edit balasan' : 'Tulis balasan'}</h3>
      <BodyField draft={draft} label="Isi balasan" rows={3} />
      <DisclosureField draft={draft} />
      <DraftProblems draft={draft} noun="Balasan" saving={saving} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" loading={saving} loadingLabel={isEdit ? 'Menyimpan…' : 'Mengirim…'}>{isEdit ? 'Simpan perubahan' : 'Kirim balasan'}</Button>
        {isEdit ? <Button variant="secondary" onClick={onCancel} disabled={saving}>Batal</Button> : <p className="text-caption text-ink-2">Draf tetap ada selama halaman ini terbuka.</p>}
      </div>
    </form>
  );
}
