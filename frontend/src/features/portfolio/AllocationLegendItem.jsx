import { MoneyText } from '../../components/index.js';
import { formatShare } from './portfolioFormat.js';

/**
 * One line of the legend of "Komposisi aset" (molecule): a swatch, the name, its share and its amount. The share and the amount are given; a missing one says "Belum tersedia". The swatch is
 * decoration (the words carry the meaning).
 *
 * @param {{ label: string, share: number | null, amount: string | null, swatchClass: string }} props
 */
export function AllocationLegendItem({ label, share, amount, swatchClass }) {
  const text = share === null ? null : formatShare(share);
  return (
    <li className="flex items-start gap-3">
      <span aria-hidden="true" className={`mt-1.5 size-3 shrink-0 rounded-pill bg-current ${swatchClass}`} />
      <div className="min-w-0">
        <p className="text-body text-ink">{label} {text ?? <span className="text-ink-2">Belum tersedia</span>}</p>
        <p className="text-label text-ink-2"><MoneyText value={amount} size="label" /></p>
      </div>
    </li>
  );
}
