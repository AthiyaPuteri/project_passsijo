import { Button, StatusBadge, Timestamp } from '../../components/index.js';
import { OUTBOX_STATUS_WORDS, describeErrorCategory } from './staffOpsModel.js';

/** The facts of one outbox event, from the contract's fields only (no payload). Text of the server is drawn as plain text and may wrap anywhere. */
export function DetailList({ event }) {
  const row = (label, value) => (
    <div className="flex min-w-0 flex-col sm:flex-row sm:gap-3">
      <dt className="shrink-0 text-caption text-ink-2 sm:w-40">{label}</dt>
      <dd className="min-w-0 break-words text-label text-ink">{value}</dd>
    </div>
  );
  return (
    <dl className="flex flex-col gap-1.5">
      {row('Jenis peristiwa', event.eventType)}
      {row('Agregat', `${event.aggregateType} ${event.aggregateKey}`)}
      {row('Kunci identitas', event.dedupeKey)}
      {row('Status', OUTBOX_STATUS_WORDS[event.status])}
      {row('Percobaan', `${event.attemptCount} kali`)}
      {row('Kategori galat terakhir', describeErrorCategory(event.lastErrorCode))}
      {row('Percobaan terakhir', <Timestamp value={event.lastAttemptAt} placeholder="Belum ada" />)}
      {row('Dibuat', <Timestamp value={event.createdAt} />)}
    </dl>
  );
}

/**
 * One dead event as a card (a list on a narrow screen, two columns on a wide one). The replay button exists only when `canReplay`; otherwise the card says it is read only. The button names the event, so it can not be mistaken for another one.
 * @param {{ event: object, canReplay: boolean, disabled: boolean, onReplay: (event: object) => void }} props
 */
export function OutboxEventCard({ event, canReplay, disabled, onReplay }) {
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-card bg-panel p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sub font-bold text-ink">Pekerjaan #{event.outboxEventId}</h3>
        <StatusBadge tone="turun">{OUTBOX_STATUS_WORDS[event.status]}</StatusBadge>
      </div>
      <DetailList event={event} />
      {canReplay ? (
        <div><Button variant="secondary" disabled={disabled} onClick={() => onReplay(event)}>{`Kirim ulang #${event.outboxEventId}`}</Button></div>
      ) : (
        <p className="text-caption text-ink-2">Hanya baca: mengirim ulang memerlukan peran Operasi trading atau Admin.</p>
      )}
    </li>
  );
}
