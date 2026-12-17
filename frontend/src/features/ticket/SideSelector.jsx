import { useId } from 'react';
import { cx } from '../../utils/cx.js';

const SIDES = Object.freeze([Object.freeze({ value: 'BUY', label: 'Beli' }), Object.freeze({ value: 'SELL', label: 'Jual' })]);

/**
 * The Beli / Jual switch of the order ticket (molecule; FigCraft "Beli | Jual"). It is two native radio buttons in a named group, so the keyboard (arrows, Tab) and a screen reader work as everywhere:
 * the chosen side is the checked radio AND the bold word on the lifted segment (never colour alone), the focus is drawn on the segment. It is controlled: it only reports the choice. Choosing a side is
 * a LOCAL change of how the ticket looks (the labels and the third row); it sends nothing and decides nothing.
 *
 * @param {{ value: 'BUY' | 'SELL', onChange: (side: 'BUY' | 'SELL') => void }} props
 */
export function SideSelector({ value, onChange }) {
  const group = useId();
  return (
    <fieldset className="mt-6 min-w-0 border-0 p-0">
      <legend className="sr-only">Sisi order</legend>
      <div className="relative inline-flex w-full rounded-pill bg-disabled p-1">
        {/* The lifted segment: it slides to the chosen side (both are equally wide). The radio and the bold word change at once. */}
        <span aria-hidden="true" className="mo-thumb absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-pill bg-panel shadow-card" style={{ transform: value === 'SELL' ? 'translateX(100%)' : 'translateX(0)' }} />
        {SIDES.map((side) => (
          <label
            key={side.value}
            className={cx(
              'focus-ring-within relative flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-pill px-4 text-body',
              value === side.value ? 'font-bold text-ink' : 'text-ink-2',
            )}
          >
            <input type="radio" name={group} value={side.value} checked={value === side.value} onChange={() => onChange(side.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            {side.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
