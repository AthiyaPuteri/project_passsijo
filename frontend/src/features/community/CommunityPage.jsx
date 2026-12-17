import { useEffect, useId, useRef, useState } from 'react';
import { Button, LoadingState } from '../../components/index.js';
import { cx } from '../../utils/cx.js';
import { PostCard } from '../profile/PostCard.jsx';
import { PostSection } from '../profile/PostSection.jsx';
import { ProfileAvatar } from '../profile/ProfileAvatar.jsx';
import { ReportDialog } from '../profile/ProfileDialogs.jsx';
import { ProfileLink, TEXT_LINK } from '../profile/ProfileLink.jsx';
import { postPath } from '../profile/profileLinks.js';
import { CommunityRules } from './CommunityRules.jsx';
import { describeEmptyFeed, describeSent } from './communityModel.js';
import { PostForm } from './PostForm.jsx';
import { CARD, ProfileNeeded } from './writingParts.jsx';

const TITLE_ID = 'komunitas-title';
const SCOPES = [['all', 'Terbaru'], ['following', 'Diikuti']];

/** What the feed shows: everybody or the people I follow, and one topic or all of them. The choice goes to the address (the caller does that). */
function FeedFilters({ scope, topic, topics, onFilter }) {
  const id = useId();
  const isListed = topic === null || topics.list.some(({ slug }) => slug === topic);
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div role="group" aria-label="Postingan siapa" className="inline-flex max-w-full rounded-pill bg-disabled">
        {SCOPES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={scope === value}
            onClick={() => onFilter({ scope: value, topic })}
            className={cx('mo-tint focus-ring min-h-11 rounded-pill px-4 text-label text-ink', scope === value && 'bg-panel font-bold shadow-card')}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex min-w-0 max-w-full items-center gap-2">
        <label htmlFor={id} className="text-label text-ink-2">Topik</label>
        <select id={id} value={topic ?? ''} onChange={(event) => onFilter({ scope, topic: event.target.value || null })} className="focus-ring min-h-11 min-w-0 max-w-full flex-1 rounded-pill border border-line bg-panel px-4 text-label text-ink">
          <option value="">Semua topik</option>
          {topics.list.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
          {isListed ? null : <option value={topic}>{topic}</option>}
        </select>
      </div>
    </div>
  );
}

/** Said after a post was sent, above the form that closes then: it takes the focus, so it is on the screen too. A post that is held is in no list, so this link is the way to it. */
function Sent({ post }) {
  const held = post.status !== 'PUBLISHED';
  const box = useRef(null);
  useEffect(() => {
    box.current.focus();
  }, []);
  return (
    <div ref={box} tabIndex={-1} role="status" className={cx('mb-5 outline-none flex flex-wrap items-center gap-x-3 rounded-md px-4 py-1 text-label', held ? 'bg-warning-soft text-warning' : 'bg-gain-soft text-gain')}>
      <p className="py-2">{describeSent(post, 'post')}</p>
      <ProfileLink to={postPath(post.postId)} className={TEXT_LINK}>Lihat postingan</ProfileLink>
    </div>
  );
}

/**
 * The community (FigCraft "Komunitas"): write a post, and read what others wrote, one page of the server at a time. It draws the state of the reads it is given and fetches nothing.
 *
 * Not from the design: "Riset yang sering dirujuk" (the contract has no such list) and following from the list (a post does not say whether I follow its writer; the profile does).
 *
 * @param {object} props
 * @param {{ scope: 'all' | 'following', topic: string | null, page: number }} props.filters
 * @param {(filters: { scope: string, topic: string | null }) => void} props.onFilter
 * @param {(page: number) => void} props.onPageChange
 * @param {object} props.me my profile, see useMyProfile
 * @param {object} props.topics see useTopics
 * @param {object} props.feed see PostSection
 * @param {object} props.actions see useCommunityPage
 */
export function CommunityPage({ filters, onFilter, onPageChange, me, topics, feed, actions }) {
  const [sent, setSent] = useState(null);
  const [reported, setReported] = useState(null);
  const { scope, topic } = filters;

  const write = async (body) => {
    setSent(null);
    const result = await actions.write(body);
    if (result.ok) setSent(result.answer);
    return result;
  };
  const report = (post) => {
    actions.clearMessages(); // an old failure does not belong to the dialog that opens now
    setReported(post);
  };
  const showAll = topic === null ? null : <Button variant="secondary" onClick={() => onFilter({ scope, topic: null })}>Tampilkan semua topik</Button>;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 id={TITLE_ID} tabIndex={-1} className="text-page font-bold text-ink outline-none">Komunitas</h1>
        <p className="mt-1 text-body text-ink-2">Diskusi sesama investor latihan. Moderator memeriksa laporan dan tulisan yang ditahan.</p>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,776fr)_minmax(0,480fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-label="Tulis postingan" className={CARD}>
            {sent ? <Sent key={sent.postId} post={sent} /> : null}
            {me.status === 'loading' ? <LoadingState embedded label="Memuat profil Anda…" shape="text" rows={3} /> : null}
            {me.status === 'none' ? <ProfileNeeded what="ikut menulis dan memberi reaksi" /> : null}
            {me.status === 'ready' || me.status === 'error' ? (
              <div className="flex min-w-0 items-start gap-4">
                <span className="hidden sm:block"><ProfileAvatar name={me.data?.displayName} size="post" /></span>
                <PostForm post={null} topics={topics} saving={actions.pending.write === true} onSend={write} />
              </div>
            ) : null}
          </section>
          <PostSection
            id="feed-title"
            title="Postingan"
            section={feed}
            empty={{ ...describeEmptyFeed(filters), action: showAll }}
            onPageChange={onPageChange}
            toolbar={<FeedFilters scope={scope} topic={topic} topics={topics} onFilter={onFilter} />}
            renderPost={(post) => (
              <PostCard
                key={post.postId}
                variant="feed"
                post={post}
                pending={actions.pending[`post:${post.postId}`] === true}
                message={actions.messages[`post:${post.postId}`]}
                onReact={me.status === 'none' ? null : actions.react}
                onReport={report}
              />
            )}
          />
        </div>
        <CommunityRules />
      </div>
      {reported ? <ReportDialog post={reported} pending={actions.pending.report === true} message={actions.messages.report} onReport={actions.report} onClose={() => setReported(null)} returnFocusId={TITLE_ID} /> : null}
    </div>
  );
}
