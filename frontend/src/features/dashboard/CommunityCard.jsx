import { cx } from '../../utils/cx.js';
import { DashboardLink } from './DashboardLink.jsx';
import { Panel, PanelHeader } from './Panel.jsx';
import { SectionView } from './SectionView.jsx';

const AVATARS = {
  orange: 'bg-orange-soft text-orange-ink',
  teal: 'bg-primary-soft text-primary-ink',
};

/**
 * "Diskusi komunitas" card (FigCraft Beranda): the latest posts. Each post opens its page; the avatar is initials only (decorative).
 *
 * Data: GET /feed (published posts, newest first). The text is plain text and is shown as text, clamped to three lines.
 *
 * @param {{ section: object }} props
 */
export function CommunityCard({ section }) {
  return (
    <Panel labelledBy="komunitas-title" busy={section.status === 'loading'}>
      <PanelHeader id="komunitas-title" title="Diskusi komunitas" pillar="connect" pillarLabel="CONNECT" action={<DashboardLink to="/app/community">Buka komunitas</DashboardLink>} />
      <SectionView section={section} loadingLabel="Memuat diskusi…" emptyTitle="Belum ada diskusi." placeholderClass="min-h-[180px]" skeleton={{ shape: 'text', rows: 3 }}>
        {(posts) => (
          <ul className="mt-4">
            {posts.map((post) => (
              <li key={post.id} className="border-b border-line py-3 first:pt-2 last:border-b-0">
                <DashboardLink to={`/app/community/posts/${post.id}`} className="focus-ring flex gap-3 rounded-sm text-left no-underline">
                  <span aria-hidden="true" className={cx('inline-flex size-8 shrink-0 items-center justify-center rounded-pill text-label font-bold', AVATARS[post.tone] ?? AVATARS.teal)}>{post.initials}</span>
                  <span className="min-w-0">
                    <span className="block text-label text-ink-2">{post.author}{post.when ? `, ${post.when}` : ''}</span>
                    <span className="mt-1 line-clamp-3 block text-body text-ink">{post.text}</span>
                    <span className="mt-1 block text-label text-ink-2">{post.replies} balasan</span>
                  </span>
                </DashboardLink>
              </li>
            ))}
          </ul>
        )}
      </SectionView>
    </Panel>
  );
}
