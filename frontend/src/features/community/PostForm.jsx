import { useContext, useEffect, useId, useRef, useState } from 'react';
import { Button, FormField, Icon, IconButton, TextInput } from '../../components/index.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { cx } from '../../utils/cx.js';
import { checkPostInput, fieldLabel, MAX_SYMBOLS, MAX_TOPICS, toPostInput } from '../../utils/postContract.js';
import { TextArea } from '../profile/TextArea.jsx';
import { describeWritingProblem } from './communityModel.js';
import { COMMUNITY_MESSAGES } from './messages.js';
import { PictureField } from './PictureField.jsx';
import { ResearchLinksField } from './ResearchLinksField.jsx';
import { filesToSend, usePicture } from './usePicture.js';
import { useDraft } from './useDraft.js';
import { autoChoice, choiceOf, disclosureText, heldIn, HeldSymbolsContext } from './affiliation.js';
import { AffiliationField, BodyField, DraftProblems } from './writingParts.jsx';

/** The parts a post can have beside its text. They are behind a button: most posts have none. */
const MORE = ['title', 'thesis', 'evidenceText', 'riskStatement', 'investmentHorizon', 'symbols', 'topics', 'researchLinks', 'sponsorName'];
const FIELDS = ['body', 'conflictDisclosure', 'attachments', ...MORE];

const LONG = ['thesis', 'evidenceText', 'riskStatement'];

/** The form holds the affiliation as a choice ('' | 'yes' | 'no'); the post holds it as a text. */
const toInput = (post) => ({ ...toPostInput(post), conflictDisclosure: choiceOf(post?.conflictDisclosure) });
/** The held stocks a draft of a post is about: its codes, and its texts. */
const hitsOf = (held, input) => heldIn(held.symbols, { symbols: input.symbols.split(','), texts: [input.title, input.body, input.thesis, input.evidenceText, input.riskStatement] });

function Topics({ draft, topics }) {
  const t = useT(COMMUNITY_MESSAGES);
  const { input, problems, change } = draft;
  const messageId = useId();
  const toggle = (slug) => change('topics', input.topics.includes(slug) ? input.topics.filter((item) => item !== slug) : [...input.topics, slug]);
  return (
    <fieldset aria-describedby={messageId}>
      <legend className="text-label text-ink">{t('topic')}</legend>
      {topics.failed ? (
        <p id={messageId} className="mt-1 flex flex-wrap items-center gap-x-3 text-label text-ink-2">
          {t('topics.failed')}
          <Button variant="link" onClick={topics.retry} loading={topics.retrying} loadingLabel={t('reloading')}>{t('topics.retry')}</Button>
        </p>
      ) : (
        <>
          <div className="mt-1 flex flex-wrap gap-x-6">
            {topics.list.map(({ slug, name }) => (
              <label key={slug} className="flex min-h-11 cursor-pointer items-center gap-3 text-body text-ink">
                <input type="checkbox" name="topics" value={slug} checked={input.topics.includes(slug)} onChange={() => toggle(slug)} className="focus-ring size-5 shrink-0 accent-primary" />
                {name}
              </label>
            ))}
          </div>
          {problems.topics ? <p id={messageId} role="alert" className="text-label text-loss">{problems.topics}</p> : <p id={messageId} className="text-caption text-ink-2">{t('topics.max', { max: MAX_TOPICS })}</p>}
        </>
      )}
    </fieldset>
  );
}

/**
 * Write a post, or change one of mine. What can be seen at once is checked here, the rest is the server's answer, shown at its field. A failed send keeps every word, as long as the page is open.
 *
 * A new post starts as one text box; the rest of the form opens when the writer goes to it. An edit opens below a link elsewhere, so its heading takes the focus.
 *
 * @param {object} props
 * @param {object | null} props.post the post that is edited; null for a new one
 * @param {{ list: { slug: string, name: string }[], failed: boolean, retry: () => void, retrying: boolean }} props.topics
 * @param {boolean} props.saving
 * @param {(body: object, from: object | null) => Promise<object>} props.onSend see useDraft
 * @param {(saved: object) => void} [props.onSaved] an edit was saved
 * @param {() => void} [props.onCancel] closes the form of an edit
 * @param {(file: File) => Promise<object>} [props.onUpload] uploads a picture or a PDF (see usePicture); without it the form has neither
 * @param {string} [props.labelledBy] the id of a heading outside the form that names it (a popup draws its own); the form then has no heading of its own, and the popup takes care of the focus
 * @param {React.ReactNode} [props.avatar] a new post: the writer's picture, before the post box
 * @param {string} [props.prompt] a new post: what the closed post box asks ("Tulis postingan")
 *
 * A new post starts as one line, like the post box of a social feed: the writer's picture, a rounded box and a picture button.
 * Using the box (or the picture button) opens the whole form below it; Batal and sending close it again.
 */
export function PostForm({ post, topics, saving, onSend, onSaved, onCancel, onUpload, labelledBy, avatar = null, prompt }) {
  const t = useT(COMMUNITY_MESSAGES);
  const language = useLanguage();
  const isEdit = post !== null;
  const [opened, setOpened] = useState(isEdit);
  const [more, setMore] = useState(() => isEdit && (post.files.length > 0 || MORE.some((field) => toPostInput(post)[field].length > 0)));
  const form = useRef(null);
  const [held, setHeld] = useState(false); // the post was sent while its picture or PDF was not uploaded
  const holdings = useContext(HeldSymbolsContext);
  const picture = usePicture({ original: post, onUpload, onChange: (differs) => draft.change('attachments', differs ? null : undefined), keepAs: isEdit ? undefined : 'post:picture', language }); // clears what the server said about the picture, and marks the draft as changed
  const pdf = usePicture({ kind: 'pdf', original: post, onUpload, onChange: (differs) => draft.change('pdf', differs ? null : undefined), keepAs: isEdit ? undefined : 'post:pdf', language });
  const draft = useDraft({
    form,
    original: post,
    keepAs: isEdit ? undefined : 'post',
    toInput,
    check: (values, version) => {
      const hits = hitsOf(holdings, values);
      return checkPostInput({ ...values, conflictDisclosure: disclosureText(values.conflictDisclosure || autoChoice(holdings, hits), hits, language) }, version, language);
    },
    fields: FIELDS,
    describe: (error) => describeWritingProblem(error, isEdit ? 'edit' : 'post', language),
    onSend: (body, from) => onSend({ ...body, ...filesToSend(post, [picture, pdf]) }, from),
    onSent: (result) => {
      if (isEdit) onSaved?.(result.answer);
      else {
        picture.undo(); // they went with the post: words typed meanwhile have none
        pdf.undo();
        close();
      }
    },
    onProblems: (found) => {
      setOpened(true);
      if (MORE.some((field) => found[field])) setMore(true);
    },
  });
  const { input, problems, change } = draft;
  const hits = hitsOf(holdings, input);
  const open = opened || input.body !== '' || picture.choice.kind !== 'kept' || pdf.choice.kind !== 'kept'; // text does not always come with a focus (dictation)
  const ownTitleId = useId();
  const titleId = labelledBy ?? ownTitleId;
  const moreId = useId();
  const heading = useRef(null);
  useEffect(() => {
    if (isEdit) heading.current?.focus();
  }, [isEdit]);
  const focusNext = useRef(null); // the name of a field that is not drawn yet: it gets the focus once the form (or its rest) is open
  useEffect(() => {
    const field = open && focusNext.current ? form.current?.elements.namedItem(focusNext.current) : null;
    if (!field) return;
    focusNext.current = null;
    field.focus?.();
  }, [open, more]);
  const closed = !isEdit && !open;

  const close = () => {
    setMore(false);
    setOpened(false);
  };
  const submit = (event) => {
    event.preventDefault();
    if (saving) return;
    const late = [picture, pdf].find((file) => file.holdsBack() !== null);
    setHeld(late !== undefined);
    if (late === undefined) draft.submit();
    else if (late === pdf && !more) {
      focusNext.current = 'pdf';
      setMore(true);
    } else form.current?.elements.namedItem(late === pdf ? 'pdf' : 'attachments')?.focus?.();
  };
  const cancel = () => {
    if (isEdit) onCancel();
    else {
      draft.clear();
      picture.reset();
      pdf.reset();
      setHeld(false);
      close();
    }
  };
  const line = (field, hint, label = fieldLabel(field, language)) => (
    <FormField label={label} error={problems[field]} hint={hint}>
      {(control) => <TextInput {...control} name={field} autoComplete="off" value={input[field]} onChange={(event) => change(field, event.target.value)} />}
    </FormField>
  );

  return (
    <form ref={form} noValidate aria-labelledby={titleId} onSubmit={submit} className={cx('flex min-w-0 flex-1 flex-col', isEdit ? 'max-w-col-major gap-5' : 'gap-4')}>
      {labelledBy ? null : <h2 id={titleId} ref={heading} tabIndex={-1} className={isEdit ? 'text-section text-ink outline-none' : 'sr-only'}>{t(isEdit ? 'editPost' : 'writePost')}</h2>}
      <div className="flex min-w-0 items-start gap-3">
        {isEdit ? null : avatar}
        <div className="min-w-0 flex-1">
          <BodyField draft={draft} label={t('form.body')} placeholder={isEdit ? t('form.placeholder') : (prompt ?? t('form.placeholder'))} rows={open ? 5 : 1} compact={!isEdit} closed={closed} onFocus={() => setOpened(true)} />
        </div>
        {closed && onUpload ? (
          <IconButton
            icon="add-photo-alternate"
            variant="accent"
            label={t('pic.add')}
            onClick={() => {
              focusNext.current = 'attachments';
              setOpened(true);
            }}
          />
        ) : null}
      </div>
      {open ? (
        // an edit is open from the start: only a new post unfolds
        <div className={cx('flex flex-col', isEdit ? 'gap-5' : 'mo-enter gap-4')}>
          <AffiliationField draft={draft} auto={autoChoice(holdings, hits)} hits={hits} held={holdings} />
          {onUpload ? <PictureField picture={picture} error={problems.attachments ?? (held ? picture.holdsBack() : null) ?? undefined} saving={saving} /> : null}
          <div>
            <Button variant="link" aria-expanded={more} aria-controls={moreId} onClick={() => setMore(!more)}>
              {t(more ? 'form.moreOpen' : 'form.moreClosed')}
              <span className="mo-chevron"><Icon name="chevron-down" size={16} /></span>
            </Button>
            <div id={moreId} hidden={!more} className="mo-enter mt-3">
              {more ? (
                <div className="flex flex-col gap-5">
                  {line('title', t('form.title.hint'))}
                  {LONG.map((field) => (
                    <FormField key={field} label={fieldLabel(field, language)} error={problems[field]} hint={t(`form.${field}.hint`)}>
                      {(control) => <TextArea {...control} name={field} rows={3} value={input[field]} onChange={(event) => change(field, event.target.value)} />}
                    </FormField>
                  ))}
                  {line('investmentHorizon', t('form.investmentHorizon.hint'))}
                  {line('symbols', t('form.symbols.hint', { max: MAX_SYMBOLS }), t('form.symbols'))}
                  <Topics draft={draft} topics={topics} />
                  <ResearchLinksField draft={draft} />
                  {onUpload ? <PictureField picture={pdf} error={(held ? pdf.holdsBack() : null) ?? undefined} saving={saving} /> : null}
                  {line('sponsorName', t('form.sponsorName.hint'))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      <DraftProblems draft={draft} kind="post" saving={saving} />
      {isEdit ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={saving} loadingLabel={t('saving')}>{t('saveChanges')}</Button>
          <Button variant="secondary" onClick={cancel} disabled={saving}>{t('cancel')}</Button>
        </div>
      ) : null}
      {open && !isEdit ? (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
          <Button variant="secondary" onClick={cancel} disabled={saving}>{t('cancel')}</Button>
          <Button type="submit" loading={saving} loadingLabel={t('sending')}>{t('post')}</Button>
        </div>
      ) : null}
    </form>
  );
}
