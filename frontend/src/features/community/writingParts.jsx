import { Button, EmptyState, FormField } from '../../components/index.js';
import { ProfileLink, PILL_LINK } from '../profile/ProfileLink.jsx';
import { MY_PROFILE_PATH } from '../profile/profileLinks.js';
import { formatCount } from '../profile/profileModel.js';
import { TextArea } from '../profile/TextArea.jsx';
import { POST_LIMITS } from '../../utils/postContract.js';

/** White card of the community screens, as on the profile pages. */
export const CARD = 'min-w-0 rounded-card bg-panel p-5 shadow-card sm:p-8';

/** The main text, with how much of it is used. */
export function BodyField({ draft, label, placeholder, rows, onFocus }) {
  const { max } = POST_LIMITS.body;
  return (
    <FormField label={label} required error={draft.problems.body} hint={`${formatCount(draft.input.body.length)} / ${formatCount(max)} karakter`}>
      {(control) => <TextArea {...control} name="body" rows={rows} placeholder={placeholder} value={draft.input.body} onFocus={onFocus} onChange={(event) => draft.change('body', event.target.value)} />}
    </FormField>
  );
}

/** The interest of the writer. The contract asks for it with every post and every reply, so a reader can weigh what is said. */
export function DisclosureField({ draft }) {
  return (
    <FormField label="Kepentingan Anda" required error={draft.problems.conflictDisclosure} hint={'Sebutkan bila Anda memegang saham yang dibahas atau dibayar untuk menulis. Jika tidak ada, tulis "Tidak ada".'}>
      {(control) => <TextArea {...control} name="conflictDisclosure" rows={2} value={draft.input.conflictDisclosure} onChange={(event) => draft.change('conflictDisclosure', event.target.value)} />}
    </FormField>
  );
}

/** What is wrong with the whole form, and the choice when the text was changed somewhere else meanwhile: nothing is overwritten unless the customer says so. */
export function DraftProblems({ draft, noun, saving }) {
  const { conflict, problems } = draft;
  return (
    <>
      {problems.form ? <p role="alert" className="text-label text-loss">{problems.form}</p> : null}
      {conflict ? (
        <div role="alert" className="flex flex-col gap-3 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">
          {conflict.latest ? (
            <>
              <p>{noun} ini sudah berubah sejak Anda mulai mengedit. Tulisan Anda belum tersimpan dan masih ada di formulir. Isi yang tersimpan sekarang:</p>
              <p className="max-h-60 overflow-y-auto whitespace-pre-line break-words rounded-md bg-panel px-4 py-3 text-body text-ink">{conflict.latest.body}</p>
              <div className="flex flex-wrap gap-3">
                <Button variant="secondary" onClick={draft.takeLatest} disabled={saving}>Pakai isi terbaru</Button>
                <Button variant="secondary" onClick={draft.keepMine} loading={saving} loadingLabel="Menyimpan…">Ganti dengan tulisan saya</Button>
              </div>
            </>
          ) : (
            <p>{noun} ini sudah berubah sejak Anda mulai mengedit, dan isi terbarunya belum dapat dimuat. Salin tulisan Anda, muat ulang halaman, lalu edit lagi.</p>
          )}
        </div>
      ) : null}
    </>
  );
}

/** In the place of a form: nobody writes without a community profile. */
export function ProfileNeeded({ what }) {
  return (
    <EmptyState
      embedded
      title={`Buat profil komunitas untuk ${what}.`}
      description="Orang lain melihat handle dan nama dari profil itu, bukan username atau email Anda."
      action={<ProfileLink to={MY_PROFILE_PATH} className={PILL_LINK}><span className="mo-face">Buat profil</span></ProfileLink>}
    />
  );
}
