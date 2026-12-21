import { useId, useState } from 'react';
import { Button, FormField } from '../../components/index.js';
import { CUSTOMER_REPLY_TEXT, INTERNAL_NOTE_TEXT } from './staffSupportModel.js';

const AREA = 'mo-tint w-full rounded-md border border-ink-3 bg-panel px-4 py-3 text-body text-ink focus-box min-h-28 resize-y disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled disabled:text-ink-3';

function Choice({ name, value, checked, disabled, onChange, title, children, internal }) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-md p-3 ${internal ? 'border-2 border-dashed border-warning' : 'border border-ink-3'} ${checked ? 'bg-bg' : 'bg-panel'}`}>
      <input type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={onChange} className="mt-1 h-5 w-5 shrink-0" />
      <span className="min-w-0"><span className="block font-bold text-ink">{title}</span><span className="block text-caption text-ink-2">{children}</span></span>
    </label>
  );
}

/**
 * The form of a message on a case the staff member works on. THE CHOICE IS EXPLICIT AND NEVER CARRIED OVER: nothing is selected at first, the person chooses "Balas nasabah" or "Catatan internal" (two radio buttons with their meaning in words, the
 * internal one boxed with a dashed border and a lock in words), the text under the choice says who will read it, and the button names what it does ("Kirim ke nasabah" or "Simpan catatan internal"). After a CONFIRMED send the text AND the choice are
 * cleared, so the next message starts without a choice. After a refusal or an uncertain outcome the draft and the choice stay (it lives only here, in memory). The form sends nothing itself: it calls `onSubmit({ body, visibility })` and reads its
 * result ('success' clears it).
 *
 * @param {{ disabled: boolean, submitting: boolean, problems: { body?: string, visibility?: string }, onSubmit: (input: { body: string, visibility: string | null }) => Promise<string> }} props
 */
export function ReplyComposer({ disabled, submitting, problems, onSubmit }) {
  const groupName = useId();
  const [visibility, setVisibility] = useState(null);
  const [body, setBody] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    const outcome = await onSubmit({ body, visibility });
    if (outcome === 'success') {
      setBody('');
      setVisibility(null);
    }
  };
  const label = visibility === 'CUSTOMER' ? 'Kirim ke nasabah' : visibility === 'INTERNAL' ? 'Simpan catatan internal' : 'Kirim';
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4" aria-label="Tulis pesan">
      <fieldset className="flex min-w-0 flex-col gap-2" aria-describedby={problems.visibility ? `${groupName}-problem` : undefined}>
        <legend className="mb-1 text-label font-bold text-ink">Kirim sebagai (wajib dipilih)</legend>
        <Choice name={groupName} value="CUSTOMER" checked={visibility === 'CUSTOMER'} disabled={disabled || submitting} onChange={() => setVisibility('CUSTOMER')} title="Balas nasabah">Terlihat oleh nasabah.</Choice>
        <Choice name={groupName} value="INTERNAL" checked={visibility === 'INTERNAL'} disabled={disabled || submitting} onChange={() => setVisibility('INTERNAL')} title="Catatan internal" internal>Tidak terlihat oleh nasabah.</Choice>
        {problems.visibility ? <p id={`${groupName}-problem`} role="alert" className="text-label text-loss">{problems.visibility}</p> : null}
        {visibility === 'CUSTOMER' ? <p data-visibility-notice="customer" className="rounded-md border border-ink-3 px-3 py-2 text-label text-ink">{CUSTOMER_REPLY_TEXT}</p> : null}
        {visibility === 'INTERNAL' ? <p data-visibility-notice="internal" className="rounded-md border-2 border-dashed border-warning bg-warning-soft px-3 py-2 text-label font-bold text-warning">{INTERNAL_NOTE_TEXT}</p> : null}
      </fieldset>
      <FormField label="Isi pesan" required error={problems.body} hint="Maksimal 4.000 karakter. Teks ditampilkan apa adanya, tanpa HTML.">
        {({ invalid, ...control }) => <textarea {...control} value={body} onChange={(event) => setBody(event.target.value)} rows={5} disabled={disabled || submitting} autoComplete="off" aria-invalid={invalid ? 'true' : undefined} className={AREA} />}
      </FormField>
      <div><Button type="submit" loading={submitting} loadingLabel="Mengirim…" disabled={disabled}>{label}</Button></div>
    </form>
  );
}
