import { cx } from '../../utils/cx.js';
import { Card } from './Card.jsx';
import { MarketLink } from './MarketLink.jsx';

const BASE = import.meta.env.BASE_URL;
const PILLARS = { learn: 'bg-pillar-learn', connect: 'bg-pillar-connect', invest: 'bg-pillar-invest' };

/**
 * "Pelajari dan diskusi" (FigCraft "Detail saham"): a research article and a community post about the instrument, as links, with the illustration. The
 * picture is decorative (alt ""). The links go to the research and community routes that exist.
 *
 * @param {{ items: { pillar: 'learn' | 'connect' | 'invest', label: string, title: string, to: string }[] }} props
 */
export function LearnDiscussCard({ items }) {
  return (
    <Card labelledBy="belajar-title" className="overflow-hidden">
      <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 md:flex-1">
          <h2 id="belajar-title" className="text-section text-ink">Pelajari dan diskusi</h2>
          <ul className="mt-4">
            {items.map((item) => (
              <li key={item.to} className="border-b border-line py-3 first:pt-0 last:border-b-0">
                <span className={cx('inline-flex items-center rounded-pill px-3 py-1 text-label text-ink', PILLARS[item.pillar] ?? PILLARS.invest)}>{item.label}</span>
                <MarketLink to={item.to} className="focus-ring mt-2 flex min-h-11 items-center rounded-sm text-body text-ink underline">{item.title}</MarketLink>
              </li>
            ))}
          </ul>
        </div>
        <img src={`${BASE}assets/illustrations/detail-saham-belajar.webp`} alt="" width={760} height={400} className="hidden h-[200px] w-auto shrink-0 object-contain md:block" />
      </div>
    </Card>
  );
}
