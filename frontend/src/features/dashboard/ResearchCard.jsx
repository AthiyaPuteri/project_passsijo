import { DashboardLink } from './DashboardLink.jsx';
import { Panel, PanelHeader } from './Panel.jsx';
import { SectionView } from './SectionView.jsx';

/**
 * "Riset terbaru" card (FigCraft Beranda): the latest published research and the announced AI assistant. The assistant does not exist
 * yet, so its row is plain text with "Segera hadir" and no link.
 *
 * Data: GET /research (newest first). The two reads that fail or are empty do not affect the assistant row, which is not data.
 *
 * @param {{ section: object }} props
 */
export function ResearchCard({ section }) {
  return (
    <Panel labelledBy="riset-title" busy={section.status === 'loading'}>
      <PanelHeader id="riset-title" title="Riset terbaru" pillar="learn" pillarLabel="LEARN" action={<DashboardLink to="/app/research">Semua riset</DashboardLink>} />
      <SectionView section={section} loadingLabel="Memuat riset…" emptyTitle="Belum ada riset yang terbit." placeholderClass="min-h-[140px]" skeleton={{ shape: 'text', rows: 2 }}>
        {(research) => (
          <ul className="mt-4">
            {research.map((item) => (
              <li key={item.id} className="border-b border-line py-3 first:pt-2">
                <DashboardLink to={`/app/research/${item.id}`} className="mo-link focus-ring flex min-h-11 items-center rounded-sm text-body text-ink"><span className="mo-link-text">{item.title}</span></DashboardLink>
                <p className="mt-1 text-label text-ink-2">{item.meta}</p>
              </li>
            ))}
          </ul>
        )}
      </SectionView>
      <div className="flex items-start justify-between gap-3 pt-4">
        <div className="min-w-0">
          <p className="text-body text-ink-2">Asisten riset AI</p>
          <p className="mt-1 text-label text-ink-3">Nanti Anda bisa bertanya tentang riset yang sudah terbit, lengkap dengan sumbernya.</p>
        </div>
        <span className="shrink-0 rounded-badge bg-disabled px-3 py-1 text-label text-ink-2">Segera hadir</span>
      </div>
    </Panel>
  );
}
