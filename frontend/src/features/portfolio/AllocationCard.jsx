import { Reveal } from '../../components/index.js';
import { AllocationDonut } from './AllocationDonut.jsx';
import { CardState } from './CardState.jsx';
import { AllocationLegendItem } from './AllocationLegendItem.jsx';
import { DeferredAction } from './DeferredAction.jsx';
import { PILL_LINK_CLASS, PortfolioLink } from './PortfolioLink.jsx';
import { PortfolioCard } from './PortfolioCard.jsx';
import { canDrawSlices, SWATCHES } from './portfolioFormat.js';

/**
 * "Komposisi aset" (FigCraft "Portofolio"): a ring of the shares given, a legend with each name, share and amount, and the two funding actions. The shares and the amounts are GIVEN; this
 * card does not work them out. Shares that cannot form one whole are not drawn ("Grafik komposisi belum tersedia."), and the legend still says what it was given. "Tambah dana virtual" is a link to
 * the existing funding route (as on the Beranda); "Tarik dana" is a later batch's and is disabled with its reason.
 *
 * The contract has no allocation read and gives no percentages, and this card does not work them out (the cash and the stock value are in "Total ekuitas"): from the data layer it is `unavailable` and says so (PORT-05).
 *
 * @param {{ section: { status: string, data: null | { slices: { id: string, label: string, share: number | null, amount: string | null }[] } } }} props
 */
export function AllocationCard({ section }) {
  const slices = section.status === 'ready' && section.data ? section.data.slices : null;
  const drawable = slices !== null && canDrawSlices(slices.map((slice) => ({ id: slice.id, share: slice.share })));
  return (
    <PortfolioCard labelledBy="komposisi-title" className="flex flex-col">
      <h2 id="komposisi-title" className="text-section text-ink">Komposisi aset</h2>
      <Reveal status={section.status}>
        {slices === null ? (
          <CardState section={section.status === 'ready' ? { status: 'unavailable' } : section} loadingLabel="Memuat komposisi aset…" skeleton={{ shape: 'facts', rows: 4 }} unavailableText="Komposisi aset belum tersedia." title="Komposisi aset tidak dapat dimuat" />
        ) : (
          <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-6">
            <div role="img" aria-label={`Komposisi aset: ${slices.map((slice) => `${slice.label} ${slice.share === null ? 'belum tersedia' : `${slice.share.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`}`).join(', ')}`}>
              <AllocationDonut slices={drawable ? slices.map((slice) => ({ id: slice.id, share: slice.share })) : []} centerLabel={`${slices.length} jenis aset`} />
            </div>
            <ul aria-label="Rincian komposisi aset" className="flex min-w-0 flex-col gap-4">
              {slices.map((slice, index) => (
                <AllocationLegendItem key={slice.id} label={slice.label} share={slice.share} amount={slice.amount} swatchClass={SWATCHES[index] ?? 'text-ink-3'} />
              ))}
            </ul>
          </div>
        )}
      </Reveal>
      <div className="mt-auto flex flex-wrap gap-3 pt-8">
        <div className="min-w-[180px] flex-1"><PortfolioLink to="/app/funding" className={PILL_LINK_CLASS}><span className="mo-face">Tambah dana virtual</span></PortfolioLink></div>
        <DeferredAction reason="Tarik dana belum tersedia.">Tarik dana</DeferredAction>
      </div>
    </PortfolioCard>
  );
}
