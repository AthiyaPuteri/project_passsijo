import { DashboardLink } from './DashboardLink.jsx';
import { Panel, PanelHeader } from './Panel.jsx';
import { SectionView } from './SectionView.jsx';
import { useT } from '../../i18n/index.js';
import { DASHBOARD_MESSAGES } from './messages.js';


/**
 * "Diskusi komunitas" card (FigCraft Beranda): the latest posts. The name opens the writer's profile, the text opens the post; the avatar is initials only (decorative).
 *
 * Data: GET /feed (published posts, newest first). The text is plain text and is shown as text, clamped to three lines.
 *
 * @param {{ section: object }} props
 */
export function CommunityCard({ section }) {
  const t = useT(DASHBOARD_MESSAGES);
  return (
    <Panel labelledBy="komunitas-title" busy={section.status === 'loading'}>
      <PanelHeader id="komunitas-title" title={t('community.title')} action={<DashboardLink to="/app/community">{t('community.open')}</DashboardLink>} />
      <SectionView section={section} loadingLabel={t('community.loading')} emptyTitle={t('community.empty')} placeholderClass="min-h-[180px]" skeleton={{ shape: 'text', rows: 3 }}>
        {(posts) => (
          <ul className="mo-rows mt-4">
            {posts.map((post) => (
              <li key={post.id} className="flex gap-3 border-b border-line py-3 first:pt-2 last:border-b-0">
                <span aria-hidden="true" className="mt-1.5 inline-flex size-8 shrink-0 items-center justify-center rounded-pill bg-teal-deep text-label font-bold text-on-deep">{post.initials}</span>
                <div className="min-w-0">
                  <p className="flex min-h-11 flex-wrap items-center gap-x-2 text-label text-ink-2">
                    {post.handle ? <DashboardLink to={`/app/community/profiles/${post.handle}`} className="mo-ulink focus-ring inline-flex min-h-11 items-center rounded-sm font-bold text-ink underline">{post.author}</DashboardLink> : <span>{post.author}</span>}
                    {post.when ? <span>{post.when}</span> : null}
                  </p>
                  <DashboardLink to={`/app/community/posts/${post.id}`} className="focus-ring block min-h-11 rounded-sm text-left no-underline">
                    <span className="line-clamp-3 block text-body text-ink">{post.text}</span>
                    <span className="mt-1 block text-label text-ink-2">{t('community.replies', { count: post.replies })}</span>
                  </DashboardLink>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionView>
    </Panel>
  );
}
