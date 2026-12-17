import { canDrawSlices, SWATCHES } from './portfolioFormat.js';

const SIZE = 150;
const STROKE = 24;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 3;

/**
 * The ring of "Komposisi aset" (molecule). It only DRAWS the shares it is given (arc lengths from the numbers; it adds nothing up for the customer and derives no amount). If the shares
 * cannot form one whole it draws nothing and says so, so a wrong ring is never shown. The ring is a picture: the words and the amounts are in the legend beside it, which is the text
 * alternative.
 *
 * @param {{ slices: { id: string, share: number }[], centerLabel: string }} props
 */
export function AllocationDonut({ slices, centerLabel }) {
  if (!canDrawSlices(slices)) {
    return <p className="flex size-[150px] max-w-full items-center justify-center rounded-pill border border-dashed border-line p-6 text-center text-label text-ink-2">Grafik komposisi belum tersedia.</p>;
  }
  const starts = slices.map((_, index) => slices.slice(0, index).reduce((sum, slice) => sum + (slice.share / 100) * CIRCUMFERENCE, 0));
  return (
    <div className="relative size-[150px] max-w-full shrink-0">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} aria-hidden="true" className="-rotate-90">
        {slices.map((slice, index) => {
          const length = (slice.share / 100) * CIRCUMFERENCE;
          const arc = Math.max(length - (slices.length > 1 ? GAP : 0), 0);
          return (
            <circle key={slice.id} cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="currentColor" strokeWidth={STROKE} strokeDasharray={`${arc} ${CIRCUMFERENCE - arc}`} strokeDashoffset={-starts[index]} className={SWATCHES[index]} />
          );
        })}
      </svg>
      <p className="absolute inset-0 flex items-center justify-center px-9 text-center text-label text-ink-2">{centerLabel}</p>
    </div>
  );
}

