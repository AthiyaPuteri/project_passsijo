import { useEffect, useId, useRef, useState } from 'react';
import { Button, FormField, TextInput } from '../../components/index.js';
import { BIO_MAX, checkProfileInput } from '../../utils/profileContract.js';
import { describeProfileProblem } from './profileModel.js';
import { TextArea } from './TextArea.jsx';

/**
 * Create or change my profile: the three things the contract keeps (handle, name, bio). What can be seen at once is checked here; whether a handle is free or reserved is the server's answer, shown at the field.
 * A failed save keeps what was typed. The edit form opens below the profile, so its heading takes focus then: the page scrolls to it and a screen reader starts there.
 *
 * @param {object} props
 * @param {{ handle: string, displayName: string, bio: string | null } | null} props.profile null: there is none yet
 * @param {boolean} props.saving
 * @param {(body: { handle: string, displayName: string, bio: string | null }) => Promise<{ ok: boolean, error?: any }>} props.onSave
 * @param {() => void} [props.onCancel]
 */
export function ProfileForm({ profile, saving, onSave, onCancel }) {
  const [input, setInput] = useState({ handle: profile?.handle ?? '', displayName: profile?.displayName ?? '', bio: profile?.bio ?? '' });
  const [problems, setProblems] = useState({});
  const form = useRef(null);
  const heading = useRef(null);
  const titleId = useId();
  const opensBelow = profile !== null;
  useEffect(() => {
    if (opensBelow) heading.current.focus();
  }, [opensBelow]);

  const change = (field) => (event) => {
    const value = event.target.value;
    setInput((current) => ({ ...current, [field]: value }));
    setProblems((current) => (current[field] || current.form ? { ...current, [field]: undefined, form: undefined } : current));
  };
  const show = (found) => {
    setProblems(found);
    const first = ['handle', 'displayName', 'bio'].find((field) => found[field]);
    if (first) form.current?.elements.namedItem(first)?.focus();
  };
  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const { body, errors } = checkProfileInput(input);
    if (Object.keys(errors).length > 0) {
      show(errors);
      return;
    }
    setProblems({});
    const result = await onSave(body);
    if (!result.ok) show(describeProfileProblem(result.error));
  };

  return (
    <section aria-labelledby={titleId} className="min-w-0 rounded-card bg-panel p-5 shadow-card sm:p-8">
      <h2 id={titleId} ref={heading} tabIndex={-1} className="text-section text-ink outline-none">{profile ? 'Edit profil' : 'Data profil'}</h2>
      <p className="mt-1 text-body text-ink-2">Semua orang di komunitas dapat melihat data ini. Jangan tulis nomor telepon, alamat, atau nomor rekening.</p>
      <form ref={form} noValidate onSubmit={submit} className="mt-6 flex max-w-col-major flex-col gap-5">
        <FormField label="Nama yang ditampilkan" required error={problems.displayName}>
          {(control) => <TextInput {...control} name="displayName" autoComplete="off" value={input.displayName} onChange={change('displayName')} />}
        </FormField>
        <FormField label="Handle" required error={problems.handle} hint="3 sampai 30 huruf kecil, angka, atau garis bawah. Alamat profil dan gambar cover mengikuti handle.">
          {(control) => <TextInput {...control} name="handle" autoComplete="off" autoCapitalize="none" spellCheck="false" value={input.handle} onChange={change('handle')} />}
        </FormField>
        <FormField label="Bio" error={problems.bio} hint={`Boleh dikosongkan. ${input.bio.length} dari ${BIO_MAX} karakter.`}>
          {(control) => <TextArea {...control} name="bio" value={input.bio} onChange={change('bio')} />}
        </FormField>
        {problems.form ? <p role="alert" className="text-label text-loss">{problems.form}</p> : null}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={saving} loadingLabel="Menyimpan…">{profile ? 'Simpan profil' : 'Buat profil'}</Button>
          {onCancel ? <Button variant="secondary" onClick={onCancel} disabled={saving}>Batal</Button> : null}
        </div>
      </form>
    </section>
  );
}
