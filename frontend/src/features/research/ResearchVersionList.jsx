import { StatusBadge, Timestamp } from '../../components/index.js';
import { ResearchLink } from './ResearchLink.jsx';
import { ResearchPanel } from './ResearchPanel.jsx';

/**
 * "Riwayat versi" (FigCraft s26): every readable version of the document, newest first, from the server's list. For each: the number, its status in words, the day it was published, the reporting period and whether its PDF can be downloaded. There is NO note
 * per version (the contract has none), so none is shown. Each version links to `?version=N` (the page reads that version); the version on screen is marked in words ("Versi ini"), not only by colour.
 *
 * @param {{ documentId: number, versions: ReturnType<typeof import('./researchModel.js').describeResearchDocument>['versions'], selectedNo: number | null }} props
 */
export function ResearchVersionList({ documentId, versions, selectedNo }) {
  return (
    <ResearchPanel labelledBy="riwayat-versi-title">
      <h2 id="riwayat-versi-title" className="text-section font-bold text-ink">Riwayat versi</h2>
      {versions.length === 0 ? (
        <p className="mt-3 text-body text-ink-2">Belum ada versi yang terbit.</p>
      ) : (
        <ol aria-label="Versi riset, yang terbaru lebih dulu" className="mt-3 divide-y divide-line">
          {versions.map((version) => (
            <li key={version.versionNo} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
              <div className="min-w-0">
                <p className="text-body text-ink">
                  <ResearchLink to={`/app/research/${documentId}${version.current ? '' : `?version=${version.versionNo}`}`} aria-current={version.versionNo === selectedNo ? 'true' : undefined} aria-label={`Lihat versi ${version.versionNo}`}>Versi {version.versionNo}</ResearchLink>
                  <span className="text-label text-ink-2">, <Timestamp kind="datetime" value={version.publishedAt} className="text-ink-2" /></span>
                </p>
                <p className="text-label text-ink-2">
                  {version.statusLabel}
                  {version.reportingPeriod ? `, periode ${version.reportingPeriod}` : ''}
                  {version.fileAvailable ? ', PDF tersedia' : ', PDF belum tersedia'}
                </p>
              </div>
              {version.versionNo === selectedNo ? <StatusBadge tone="aktif">Versi ini</StatusBadge> : null}
            </li>
          ))}
        </ol>
      )}
    </ResearchPanel>
  );
}
