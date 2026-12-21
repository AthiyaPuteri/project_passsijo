import { useId } from 'react';
import { Button, ModalFrame } from '../../components/index.js';
import { Fact, RefusalAlert } from './ResearchParts.jsx';

/**
 * The confirmation before a research write. It names EXACTLY what will be changed (`facts`), says what will happen (`consequences`), may hold the fields of the step (`children`: a reason, a schedule), and has ONE button that names the action. It
 * sends nothing itself: the confirmation button only calls `onConfirm`, once per press, and is off while the write is on the wire, or when `allowed` is false (the grant is gone, or the page changed since the person looked).
 * @param {{ title: string, description: string, facts: { label: string, value: string }[], consequences: string[], children?: import('react').ReactNode, confirmLabel: string, destructive?: boolean, allowed: boolean, notAllowedText?: string, submitting: boolean, refusal: { message: string, refreshHelps?: boolean } | null, onConfirm: () => void, onClose: () => void, onRefresh?: () => void, returnFocusId?: string }} props
 */
export function ConfirmDialog({ title, description, facts, consequences, children, confirmLabel, destructive = false, allowed, notAllowedText, submitting, refusal, onConfirm, onClose, onRefresh, returnFocusId }) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <ModalFrame labelledBy={titleId} describedBy={descriptionId} returnFocusId={returnFocusId} onClose={onClose}>
      <h2 id={titleId} tabIndex={-1} className="text-section font-bold text-ink">{title}</h2>
      <p id={descriptionId} className="text-body text-ink-2">{description}</p>
      {destructive ? <p className="rounded-md border-2 border-dashed border-warning bg-warning-soft px-3 py-2 text-label font-bold text-warning">Tindakan merusak: akibatnya terlihat oleh nasabah.</p> : null}
      {!allowed ? <p role="alert" className="rounded-md bg-loss-soft px-4 py-3 text-label text-loss">{notAllowedText ?? 'Anda tidak lagi dapat melakukan ini. Tutup dialog ini dan muat ulang.'}</p> : null}
      <dl className="grid gap-3 sm:grid-cols-2">{facts.map((fact) => <Fact key={fact.label} label={fact.label}>{fact.value}</Fact>)}</dl>
      <div className="flex flex-col gap-1">
        <p className="text-label font-bold text-ink">Akibatnya</p>
        <ul className="list-disc pl-5 text-body text-ink">{consequences.map((line) => <li key={line} className="min-w-0 break-words">{line}</li>)}</ul>
      </div>
      {children}
      <RefusalAlert refusal={refusal} onRefresh={onRefresh} refreshLabel="Muat ulang dan tinjau lagi" />
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onClose} disabled={submitting}>Batal</Button>
        <Button onClick={onConfirm} loading={submitting} loadingLabel="Mengirim…" disabled={!allowed}>{confirmLabel}</Button>
      </div>
    </ModalFrame>
  );
}
