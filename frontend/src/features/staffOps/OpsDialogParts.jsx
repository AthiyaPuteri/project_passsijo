import { Button } from '../../components/index.js';

export const AREA = 'mo-tint w-full rounded-md border border-ink-3 bg-panel px-4 py-3 text-body text-ink focus-box min-h-28 resize-y disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled disabled:text-ink-3';

/** The answer of the server to a refused write, as a short alert inside the dialog (our own words, never the server's text). */
export function RefusalAlert({ refusal, onRefresh }) {
  if (!refusal) return null;
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-md bg-loss-soft px-4 py-3 text-label text-loss">
      <p><span className="font-bold">Ditolak: </span>{refusal.message}</p>
      {refusal.refreshHelps && onRefresh ? <Button variant="link" onClick={onRefresh}>Muat ulang daftar</Button> : null}
    </div>
  );
}

/** The dialog buttons: Cancel, and the confirmation, which says exactly what it does and is the only submit. */
export function DialogActions({ onClose, confirmLabel, loadingLabel, submitting, disabled }) {
  return (
    <div className="flex flex-wrap justify-end gap-3">
      <Button variant="secondary" onClick={onClose} disabled={submitting}>Batal</Button>
      <Button type="submit" loading={submitting} loadingLabel={loadingLabel} disabled={disabled}>{confirmLabel}</Button>
    </div>
  );
}
