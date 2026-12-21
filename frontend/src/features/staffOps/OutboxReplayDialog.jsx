import { useId, useState } from 'react';
import { FormField, ModalFrame } from '../../components/index.js';
import { AREA, DialogActions, RefusalAlert } from './OpsDialogParts.jsx';
import { REPLAY_WARNING } from './staffOpsModel.js';
import { DetailList } from './OutboxEventCard.jsx';

/**
 * The confirmation before a dead outbox event is replayed (FigCraft s75, decision on the warning of 21c): it shows the EXACT event that was chosen, the warning that the job may already have had its effect, and asks for the
 * reason (10 to 400 characters). It sends nothing itself: the confirmation button only calls `onSubmit`, once per press. When the person no longer holds a grant that allows a replay, the confirmation is off and says so.
 *
 * @param {{ event: object, allowed: boolean, submitting: boolean, problems: object, refusal: object | null, onSubmit: (values: { reason: string }) => void, onClose: () => void, onRefresh?: () => void, returnFocusId?: string }} props
 */
export function OutboxReplayDialog({ event, allowed, submitting, problems, refusal, onSubmit, onClose, onRefresh, returnFocusId }) {
  const titleId = useId();
  const descriptionId = useId();
  const [reason, setReason] = useState('');
  const submit = (submitEvent) => {
    submitEvent.preventDefault();
    onSubmit({ reason });
  };
  return (
    <ModalFrame labelledBy={titleId} describedBy={descriptionId} returnFocusId={returnFocusId} onClose={onClose}>
      <h2 id={titleId} tabIndex={-1} className="text-section font-bold text-ink">Kirim ulang pekerjaan #{event.outboxEventId}?</h2>
      <p id={descriptionId} className="rounded-md bg-warning-soft px-4 py-3 text-body font-bold text-warning">{REPLAY_WARNING}</p>
      <p className="text-body text-ink-2">Pekerjaan kembali ke antrean dengan identitas yang sama dan jatah percobaan baru. Periksa dulu apakah efeknya (misalnya email) sudah terjadi. Server mencatat tindakan ini dengan alasan dan nama Anda.</p>
      <DetailList event={event} />
      {!allowed ? <p role="alert" className="rounded-md bg-loss-soft px-4 py-3 text-label text-loss">Peran Anda tidak lagi mengizinkan pengiriman ulang. Tutup dialog ini.</p> : null}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormField label="Alasan" required error={problems.reason} hint="10 sampai 400 karakter. Contoh: layanan email pulih, efeknya sudah dipastikan belum terjadi.">
          {({ invalid, ...control }) => <textarea {...control} value={reason} onChange={(changeEvent) => setReason(changeEvent.target.value)} rows={4} disabled={submitting} autoComplete="off" aria-invalid={invalid ? 'true' : undefined} className={AREA} />}
        </FormField>
        <RefusalAlert refusal={refusal} onRefresh={onRefresh} />
        <DialogActions onClose={onClose} confirmLabel={`Kirim ulang #${event.outboxEventId}`} loadingLabel="Mengirim…" submitting={submitting} disabled={!allowed} />
      </form>
    </ModalFrame>
  );
}
