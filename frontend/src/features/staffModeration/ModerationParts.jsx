import { Button } from '../../components/index.js';

export const AREA = 'mo-tint w-full rounded-md border border-ink-3 bg-panel px-4 py-3 text-body text-ink focus-box min-h-28 resize-y disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled disabled:text-ink-3';
export const FIELD = 'mo-tint min-h-11 w-full rounded-md border border-ink-3 bg-panel px-4 py-2 text-body text-ink focus-box disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled disabled:text-ink-3';

/** The answer of the server to a refused write, as a short alert (our own words, never the server's text). */
export function RefusalAlert({ refusal, onRefresh, refreshLabel = 'Muat ulang' }) {
  if (!refusal) return null;
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-md bg-loss-soft px-4 py-3 text-label text-loss">
      <p><span className="font-bold">Ditolak: </span>{refusal.message}</p>
      {refusal.refreshHelps && onRefresh ? <Button variant="link" onClick={onRefresh}>{refreshLabel}</Button> : null}
    </div>
  );
}

/** A label and its value in a description list. */
export function Fact({ label, children }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-caption text-ink-2">{label}</dt>
      <dd className="min-w-0 break-words text-label font-bold text-ink">{children}</dd>
    </div>
  );
}

/** One radio choice: 44 px high, the meaning in words; a destructive choice has a dashed warning frame (not colour alone: the word "Merusak" is in its text too). */
export function Choice({ name, value, checked, disabled, onChange, title, children, destructive = false }) {
  return (
    <label className={`flex min-h-11 items-start gap-3 rounded-md p-3 ${disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'} ${destructive ? 'border-2 border-dashed border-warning' : 'border border-ink-3'} ${checked ? 'bg-bg' : 'bg-panel'}`}>
      <input type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={onChange} className="mt-1 h-5 w-5 shrink-0" />
      <span className="min-w-0"><span className="block font-bold text-ink">{title}</span><span className="block text-caption text-ink-2">{children}</span></span>
    </label>
  );
}
