import { formatInstant, formatTime } from '../../utils/dates.js';
import { Card } from './Card.jsx';

const dayOf = (value) => {
  try {
    return formatInstant(value)?.split(',')[0] ?? null;
  } catch {
    return null;
  }
};

function Clock({ value, day }) {
  let short;
  let full;
  try {
    short = formatTime(value)?.replace(/ WIB$/, '') ?? null;
    full = formatInstant(value);
  } catch {
    short = null;
  }
  if (!short) return <span>Belum tersedia</span>;
  return (
    <>
      <time dateTime={value} aria-hidden="true">{day ? <span className="block">{day}</span> : null}{short}</time>
      <span className="sr-only">{full}</span>
    </>
  );
}

/**
 * "Riwayat kejadian" (FigCraft "Detail order"): what happened to the order, newest first, each with its time, and with its day when the events are not all on one day. The WORDS of an
 * event are given by the caller (orderDetailModel.js). With no events it says so; with the history not available it says that (it does not claim nothing happened).
 *
 * @param {{ events: null | { id: number | string, occurredAt: string, text: string }[] }} props null = not available
 */
export function OrderEventsCard({ events }) {
  const manyDays = events !== null && new Set(events.map((event) => dayOf(event.occurredAt))).size > 1;
  return (
    <Card labelledBy="riwayat-title">
      <h2 id="riwayat-title" className="text-section text-ink">Riwayat kejadian</h2>
      {events === null ? <p className="mt-4 text-body text-ink-2">Riwayat kejadian order ini belum tersedia.</p> : null}
      {events !== null && events.length === 0 ? <p className="mt-4 text-body text-ink-2">Belum ada kejadian untuk order ini.</p> : null}
      {events !== null && events.length > 0 ? (
        <ol aria-label="Kejadian order, terbaru di atas" className="mt-4 flex flex-col gap-4">
          {events.map((event) => (
            <li key={event.id} className="flex gap-4 text-body">
              <span className={`${manyDays ? 'w-24' : 'w-12'} shrink-0 text-label text-ink-2`}><Clock value={event.occurredAt} day={manyDays ? dayOf(event.occurredAt) : null} /></span>
              <span className="min-w-0 text-ink">{event.text}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </Card>
  );
}
