import { useContext, useEffect, useId, useRef } from 'react';
import { Button } from '../../components/index.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { checkReplyInput, toReplyInput } from '../../utils/postContract.js';
import { describeWritingProblem } from './communityModel.js';
import { COMMUNITY_MESSAGES } from './messages.js';
import { useDraft } from './useDraft.js';
import { autoChoice, choiceOf, disclosureText, heldIn, HeldSymbolsContext } from './affiliation.js';
import { AffiliationField, BodyField, DraftProblems } from './writingParts.jsx';

const FIELDS = ['body', 'conflictDisclosure'];

/**
 * Answer a post, or change one of my replies. A reply has a text and the interest of the writer, nothing else.
 *
 * @param {object} props
 * @param {object | null} props.reply the reply that is edited; null for a new one
 * @param {boolean} props.saving
 * @param {(body: object, from: object | null) => Promise<object>} props.onSend see useDraft
 * @param {() => void} [props.onCancel] closes the form: of an edit, or of a new reply where it can fold away (the post popup); the draft of a new one stays
 * @param {string} [props.keepAs] the name a new reply is kept under, see useDraft
 * @param {string[]} [props.about] the stock codes of the post that is answered: a reply about a held one starts with "affiliated: yes"
 */
export function ReplyForm({ reply, saving, onSend, onCancel, keepAs, about = [] }) {
  const t = useT(COMMUNITY_MESSAGES);
  const language = useLanguage();
  const isEdit = reply !== null;
  const form = useRef(null);
  const held = useContext(HeldSymbolsContext);
  const hitsOf = (input) => heldIn(held.symbols, { symbols: about, texts: [input.body] });
  const draft = useDraft({
    form,
    original: reply,
    keepAs,
    toInput: (original) => ({ ...toReplyInput(original), conflictDisclosure: choiceOf(original?.conflictDisclosure) }),
    check: (input) => {
      const hits = hitsOf(input);
      return checkReplyInput({ ...input, conflictDisclosure: disclosureText(input.conflictDisclosure || autoChoice(held, hits), hits, language) }, language);
    },
    fields: FIELDS,
    describe: (error) => describeWritingProblem(error, isEdit ? 'edit' : 'reply', language),
    onSend,
  });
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
      <h3 id={titleId} ref={heading} tabIndex={-1} className="text-sub font-bold text-ink outline-none">{t(isEdit ? 'reply.edit' : 'reply.write')}</h3>
      <BodyField draft={draft} label={t('reply.body')} rows={3} />
      <AffiliationField draft={draft} auto={autoChoice(held, hitsOf(draft.input))} hits={hitsOf(draft.input)} held={held} />
      <DraftProblems draft={draft} kind="reply" saving={saving} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" loading={saving} loadingLabel={t(isEdit ? 'saving' : 'sending')}>{t(isEdit ? 'saveChanges' : 'reply.send')}</Button>
        {isEdit || onCancel ? <Button variant="secondary" onClick={onCancel} disabled={saving}>{t('cancel')}</Button> : null}
        {isEdit ? null : <p className="text-caption text-ink-2">{t('reply.draftKept')}</p>}
      </div>
    </form>
  );
}
