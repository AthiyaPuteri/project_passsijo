import { useId, useState } from 'react';
import { FormField, ModalFrame, TextInput } from '../../components/index.js';
import { ACTION_WORDS, SERVICE_INFO } from './staffOpsModel.js';
import { AREA, DialogActions, RefusalAlert } from './OpsDialogParts.jsx';

/**
 * The confirmation before a service is switched (FigCraft s61/s62): it names the ONE service and the ONE action that were chosen, says what the switch does, asks for the reason (10 to 400 characters) and, for "Matikan", an optional
 * end time (Jakarta time) at which the server switches the service on again. It sends nothing itself: the confirmation button only calls `onSubmit`, once per press (it is disabled while the write is on the wire). When the person
 * no longer holds a grant that allows this switch, the confirmation is off and says so.
 *
 * @param {{ serviceCode: string, action: 'ENABLE' | 'DISABLE', allowed: boolean, submitting: boolean, problems: object, refusal: object | null, onSubmit: (values: { reason: string, expiresLocal: string }) => void, onClose: () => void, returnFocusId?: string }} props
 */
export function ServiceChangeDialog({ serviceCode, action, allowed, submitting, problems, refusal, onSubmit, onClose, returnFocusId }) {
  const titleId = useId();
  const descriptionId = useId();
  const info = SERVICE_INFO[serviceCode];
  const words = ACTION_WORDS[action];
  const [reason, setReason] = useState('');
  const [expiresLocal, setExpiresLocal] = useState('');
  const submit = (event) => {
    event.preventDefault();
    onSubmit({ reason, expiresLocal });
  };
  return (
    <ModalFrame labelledBy={titleId} describedBy={descriptionId} returnFocusId={returnFocusId} onClose={onClose}>
      <h2 id={titleId} tabIndex={-1} className="text-section font-bold text-ink">{words.verb} {info.label}?</h2>
      <p id={descriptionId} className="text-body text-ink-2">
        Anda akan {words.verb.toLowerCase()} layanan <span className="font-bold text-ink">{info.label}</span>. {action === 'DISABLE' ? info.effect : 'Layanan akan menerima permintaan lagi segera setelah perubahan ini diterapkan.'} Perubahan ini dicatat oleh server dengan alasan dan nama Anda.
      </p>
      {!allowed ? <p role="alert" className="rounded-md bg-loss-soft px-4 py-3 text-label text-loss">Peran Anda tidak lagi mengizinkan perubahan layanan ini. Tutup dialog ini.</p> : null}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormField label="Alasan" required error={problems.reason} hint="10 sampai 400 karakter. Tulis alasan yang dapat dipahami operator berikutnya.">
          {({ invalid, ...control }) => <textarea {...control} value={reason} onChange={(event) => setReason(event.target.value)} rows={4} disabled={submitting} autoComplete="off" aria-invalid={invalid ? 'true' : undefined} className={AREA} />}
        </FormField>
        {action === 'DISABLE' ? (
          <FormField label="Berakhir otomatis pada (opsional, WIB)" error={problems.expiresAt} hint="Kosongkan bila layanan tetap mati sampai dinyalakan lagi. Isi bila server harus menyalakannya kembali pada waktu itu.">
            {(control) => <TextInput {...control} type="datetime-local" value={expiresLocal} onChange={(event) => setExpiresLocal(event.target.value)} disabled={submitting} />}
          </FormField>
        ) : null}
        <RefusalAlert refusal={refusal} />
        <DialogActions onClose={onClose} confirmLabel={`${words.verb} ${info.label}`} loadingLabel="Mengirim…" submitting={submitting} disabled={!allowed} />
      </form>
    </ModalFrame>
  );
}
