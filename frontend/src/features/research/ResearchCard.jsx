import { StatusBadge, Timestamp } from '../../components/index.js';
import { ResearchLink } from './ResearchLink.jsx';

/**
 * ONE document of the list (FigCraft s25 draws a card with a summary; the contract has NO summary, so the card is built from what the server gives): the type, the title as a link, the publisher, the current version with its day, the
 * reporting period, the stocks it names (text), and whether its PDF can be downloaded. Nothing is made up. A title or a name may be long: it wraps. It fetches nothing; the destination is built from the id only.
 *
 * @param {{ item: ReturnType<typeof import('./researchModel.js').describeResearchItem> }} props
 */
export function ResearchCard({ item }) {
  const version = item.version;
  return (
    <li className="py-5">
      <article aria-label={item.title} className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-2">
          <StatusBadge tone="netral">{item.typeLabel}</StatusBadge>
          {item.accessClass === 'PUBLIC' ? null : <span>{item.accessLabel}</span>}
        </div>
        <h3 className="min-w-0 text-body font-bold text-ink [overflow-wrap:anywhere]">
          <ResearchLink to={`/app/research/${item.id}`} aria-label={`Baca riset: ${item.title}`}>{item.title}</ResearchLink>
        </h3>
        <p className="text-label text-ink-2 [overflow-wrap:anywhere]">
          {item.publisher}
          {version ? <>, <Timestamp kind="datetime" value={version.publishedAt} className="text-ink-2" />, versi {version.versionNo}</> : ', belum ada versi terbit'}
          {version?.reportingPeriod ? `, periode ${version.reportingPeriod}` : ''}
        </p>
        {item.symbols.length > 0 ? <p className="text-caption text-ink-2 [overflow-wrap:anywhere]">Saham: {item.symbols.join(', ')}</p> : null}
        {version ? <p className="text-caption text-ink-2">{version.fileAvailable ? `1 lampiran PDF${version.fileSize ? `, ${version.fileSize}` : ''}` : 'PDF belum tersedia'}</p> : null}
      </article>
    </li>
  );
}
