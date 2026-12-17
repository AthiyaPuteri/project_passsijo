import { useEffect, useId, useRef, useState } from 'react';
import { Button, FormField, TextInput } from '../../components/index.js';
import { checkPostInput, MAX_SYMBOLS, MAX_TOPICS, toPostInput } from '../../utils/postContract.js';
import { TextArea } from '../profile/TextArea.jsx';
import { describeWritingProblem } from './communityModel.js';
import { useDraft } from './useDraft.js';
import { BodyField, DisclosureField, DraftProblems } from './writingParts.jsx';

/** The parts a post can have beside its text. They are behind a button: most posts have none. */
const MORE = ['title', 'thesis', 'evidenceText', 'riskStatement', 'investmentHorizon', 'symbols', 'topics', 'sponsorName'];
const FIELDS = ['body', 'conflictDisclosure', ...MORE];

const LONG = [
  ['thesis', 'Tesis', 'Pendapat Anda dalam satu atau dua kalimat.'],
  ['evidenceText', 'Bukti', 'Data atau sumber yang mendukung pendapat itu.'],
  ['riskStatement', 'Risiko', 'Apa yang bisa membuat pendapat itu salah.'],
];

function Topics({ draft, topics }) {
  const { input, problems, change } = draft;
  const messageId = useId();
  const toggle = (slug) => change('topics', input.topics.includes(slug) ? input.topics.filter((item) => item !== slug) : [...input.topics, slug]);
  return (
    <fieldset aria-describedby={messageId}>
      <legend className="text-label text-ink">Topik</legend>
      {topics.failed ? (
        <p id={messageId} className="mt-1 flex flex-wrap items-center gap-x-3 text-label text-ink-2">
          Topik belum dapat dimuat.
          <Button variant="link" onClick={topics.retry} loading={topics.retrying} loadingLabel="Memuat ulang…">Muat ulang topik</Button>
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
          {problems.topics ? <p id={messageId} role="alert" className="text-label text-loss">{problems.topics}</p> : <p id={messageId} className="text-caption text-ink-2">Paling banyak {MAX_TOPICS}.</p>}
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
 * @param {() => void} [props.onCancel] closes the form of an edit
 */
export function PostForm({ post, topics, saving, onSend, onCancel }) {
  const isEdit = post !== null;
  const [opened, setOpened] = useState(isEdit);
  const [more, setMore] = useState(() => isEdit && MORE.some((field) => toPostInput(post)[field].length > 0));
  const form = useRef(null);
  const draft = useDraft({
    form,
    original: post,
    toInput: toPostInput,
    check: checkPostInput,
    fields: FIELDS,
    describe: (error) => describeWritingProblem(error, isEdit ? 'edit' : 'post'),
    onSend,
    onSent: isEdit ? undefined : () => close(),
    onProblems: (found) => {
      setOpened(true);
      if (MORE.some((field) => found[field])) setMore(true);
    },
  });
  const { input, problems, change } = draft;
  const open = opened || input.body !== ''; // text does not always come with a focus (dictation)
  const titleId = useId();
  const moreId = useId();
  const heading = useRef(null);
  useEffect(() => {
    if (isEdit) heading.current.focus();
  }, [isEdit]);

  const close = () => {
    setMore(false);
    setOpened(false);
  };
  const submit = (event) => {
    event.preventDefault();
    if (!saving) draft.submit();
  };
  const cancel = () => {
    if (isEdit) onCancel();
    else {
      draft.clear();
      close();
    }
  };
  const line = (field, label, hint) => (
    <FormField label={label} error={problems[field]} hint={hint}>
      {(control) => <TextInput {...control} name={field} autoComplete="off" value={input[field]} onChange={(event) => change(field, event.target.value)} />}
    </FormField>
  );

  return (
    <form ref={form} noValidate aria-labelledby={titleId} onSubmit={submit} className="flex min-w-0 max-w-col-major flex-1 flex-col gap-5">
      <h2 id={titleId} ref={heading} tabIndex={-1} className="text-section text-ink outline-none">{isEdit ? 'Edit postingan' : 'Tulis postingan'}</h2>
      <BodyField draft={draft} label="Isi postingan" placeholder="Bagikan ide atau pertanyaan tentang saham simulasi" rows={open ? 5 : 2} onFocus={() => setOpened(true)} />
      {open ? (
        <>
          <DisclosureField draft={draft} />
          <div>
            <button type="button" aria-expanded={more} aria-controls={moreId} onClick={() => setMore(!more)} className="mo-tint focus-ring inline-flex min-h-11 items-center rounded-sm px-1 text-label font-bold text-ink underline">
              {more ? 'Tutup judul, saham, dan rincian' : 'Tambah judul, saham, dan rincian'}
            </button>
            <div id={moreId} hidden={!more} className="mt-3">
              {more ? (
                <div className="flex flex-col gap-5">
                  {line('title', 'Judul', 'Boleh dikosongkan, seperti semua isian di bagian ini.')}
                  {LONG.map(([field, label, hint]) => (
                    <FormField key={field} label={label} error={problems[field]} hint={hint}>
                      {(control) => <TextArea {...control} name={field} rows={3} value={input[field]} onChange={(event) => change(field, event.target.value)} />}
                    </FormField>
                  ))}
                  {line('investmentHorizon', 'Jangka waktu', 'Misalnya 6 sampai 12 bulan.')}
                  {line('symbols', 'Kode saham', `Pisahkan dengan koma, paling banyak ${MAX_SYMBOLS}.`)}
                  <Topics draft={draft} topics={topics} />
                  {line('sponsorName', 'Nama sponsor', 'Isi hanya jika tulisan ini dibayar. Postingan akan ditandai bersponsor.')}
                </div>
              ) : null}
            </div>
          </div>
        </>
      ) : null}
      <DraftProblems draft={draft} noun="Postingan" saving={saving} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={saving} loadingLabel={isEdit ? 'Menyimpan…' : 'Mengirim…'}>{isEdit ? 'Simpan perubahan' : 'Posting'}</Button>
        {open ? <Button variant="secondary" onClick={cancel} disabled={saving}>Batal</Button> : null}
      </div>
    </form>
  );
}
