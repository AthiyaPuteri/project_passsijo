import { StatusBadge, Timestamp } from '../../components/index.js';
import { cx } from '../../utils/cx.js';
import { REACTIONS } from '../../utils/profileContract.js';
import { ProfileAvatar } from './ProfileAvatar.jsx';
import { ProfileLink, TEXT_LINK } from './ProfileLink.jsx';
import { editPostPath, postPath, profilePath } from './profileLinks.js';
import { BADGE_WORDS, canEdit, describeStatus, formatCount, REACTION_WORDS, RESEARCH_WORDS, STATUS_WORDS } from './profileModel.js';

/** The parts of a post that stand apart from its text, so a claim, its evidence and the interest of the writer are never mixed up (FE guide §16). */
const SECTIONS = [['thesis', 'Tesis'], ['evidenceText', 'Bukti'], ['riskStatement', 'Risiko'], ['investmentHorizon', 'Jangka waktu'], ['conflictDisclosure', 'Kepentingan penulis']];

/** A longer text than this is cut in the feed; the whole of it is on the page of the post. */
const LONG_TEXT = 600;

const CHIP = 'inline-flex min-h-6 items-center rounded-pill bg-bg px-3 py-1 text-label';

function Reaction({ type, post, pending, onReact }) {
  const mine = post.myReaction === type;
  const label = <span>{REACTION_WORDS[type]} <span className="font-bold">{formatCount(post.reactions[type])}</span></span>;
  if (!onReact) return <span className="inline-flex min-h-11 items-center px-1 text-label text-ink-2">{label}</span>;
  return (
    <button
      type="button"
      aria-pressed={mine}
      aria-busy={pending ? 'true' : undefined}
      onClick={() => onReact(post, mine ? null : type)}
      className={cx('mo-control mo-tint focus-ring inline-flex min-h-11 items-center rounded-pill border px-4 text-label text-ink', mine ? 'border-primary bg-primary-soft' : 'border-ink-3 bg-panel hover:bg-bg')}
    >
      <span className="mo-face">{label}</span>
    </button>
  );
}

function Author({ post }) {
  return (
    <div className="mb-2 flex min-w-0 items-center gap-3">
      <ProfileAvatar name={post.authorName} size="post" />
      <div className="flex min-w-0 flex-wrap items-center gap-x-3">
        <ProfileLink to={profilePath(post.authorHandle)} className="focus-ring inline-flex min-h-11 min-w-0 items-center rounded-sm text-body font-bold text-ink hover:underline">
          <span className="min-w-0 break-words">{post.authorName}</span>
        </ProfileLink>
        <span className="break-all text-label text-ink-2">@{post.authorHandle}</span>
        {BADGE_WORDS[post.authorBadge] ? <StatusBadge tone="aktif">{BADGE_WORDS[post.authorBadge]}</StatusBadge> : null}
      </div>
    </div>
  );
}

/**
 * One post or reply. Every text is the writer's and is drawn as plain text. Sponsorship and the writer's interest are always shown when there are any.
 *
 * @param {object} props
 * @param {'profile' | 'feed' | 'detail' | 'reply'} [props.variant] where it stands: on a profile the writer is known, on its own page (`detail`) and in the list of replies there is no link to the replies
 * @param {object} props.post utils/profileContract.js
 * @param {boolean} props.pending a reaction to this post is on its way
 * @param {string | undefined} props.message why the last reaction failed
 * @param {((post: object, type: string | null) => void) | null} props.onReact null: the viewer can not react (no profile of their own); the numbers stay
 * @param {(post: object) => void} props.onReport
 * @param {((post: object) => void) | null} [props.onEdit] opens the form on this page; without it my own post links to its page with the form open
 */
export function PostCard({ post, variant = 'profile', pending, message, onReact, onReport, onEdit = null }) {
  const titleId = `postingan-${post.postId}`;
  const isReply = post.parentPostId !== null;
  const noun = isReply ? 'balasan' : 'postingan';
  const name = `${isReply ? 'Balasan' : 'Postingan'} nomor ${post.postId}`;
  const inList = variant === 'profile' || variant === 'feed';
  const cut = inList && post.body.length > LONG_TEXT;
  const sections = isReply ? [] : SECTIONS.filter(([key]) => post[key]);
  const Heading = variant === 'detail' ? 'h2' : 'h3';
  const react = post.status === 'PUBLISHED' ? onReact : null;
  const statusNote = describeStatus(post);
  return (
    <article aria-labelledby={titleId} className={cx('min-w-0', variant !== 'detail' && 'border-b border-line py-6 first:pt-4 last:border-b-0 last:pb-0')}>
      {variant === 'profile' ? null : <Author post={post} />}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-ink-2">
        {post.publishedAt ? <Timestamp value={post.publishedAt} /> : null}
        {post.edited ? <span>Diedit</span> : null}
        {STATUS_WORDS[post.status] ? <StatusBadge tone="menunggu">{STATUS_WORDS[post.status]}</StatusBadge> : null}
        {post.sponsored ? <StatusBadge tone="menunggu">{post.sponsorName ? `Disponsori oleh ${post.sponsorName}` : 'Bersponsor'}</StatusBadge> : null}
      </p>
      <Heading id={titleId} className={post.title ? 'mt-2 break-words text-sub font-bold text-ink' : 'sr-only'}>{post.title ?? name}</Heading>
      <p className={cx('mt-2 max-w-col-major whitespace-pre-line break-words text-body text-ink', cut && 'line-clamp-8')}>{post.body}</p>
      {cut ? <ProfileLink to={postPath(post.postId)} className={TEXT_LINK}>Baca selengkapnya</ProfileLink> : null}
      {statusNote ? <p className="mt-3 max-w-col-major whitespace-pre-line break-words rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{statusNote}</p> : null}
      {isReply && post.conflictDisclosure ? <p className="mt-2 max-w-col-major whitespace-pre-line break-words text-label text-ink-2">Kepentingan penulis: {post.conflictDisclosure}</p> : null}

      {sections.length > 0 ? (
        <dl className="mt-4 flex max-w-col-major flex-col gap-3 rounded-md bg-bg p-4">
          {sections.map(([key, label]) => (
            <div key={key}>
              <dt className="text-label font-bold text-ink">{label}</dt>
              <dd className="whitespace-pre-line break-words text-body text-ink-2">{post[key]}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {post.researchLinks.length > 0 ? (
        <ul className="mt-3 flex flex-col">
          {post.researchLinks.map((link, index) => (
            <li key={index} className="flex flex-wrap items-center gap-x-1 text-label text-ink-2">
              <span>{RESEARCH_WORDS[link.relationship]}:</span>
              {link.documentId ? <ProfileLink to={`/app/research/${link.documentId}${link.versionNo === null ? '' : `?version=${link.versionNo}`}`} className={TEXT_LINK}>{link.title}</ProfileLink> : <span className="inline-flex min-h-11 items-center">tidak lagi tersedia</span>}
            </li>
          ))}
        </ul>
      ) : null}

      {post.symbols.length + post.topics.length + post.attachmentCount > 0 ? (
        <ul aria-label="Saham, topik, dan lampiran" className="mt-3 flex flex-wrap gap-2">
          {post.symbols.map((symbol) => <li key={symbol} className={cx(CHIP, 'font-bold text-ink')}>{symbol}</li>)}
          {post.topics.map((topic) => <li key={topic.slug} className={cx(CHIP, 'text-ink-2')}>{topic.name}</li>)}
          {post.attachmentCount > 0 ? <li className={cx(CHIP, 'text-ink-2')}>{post.attachmentCount} lampiran</li> : null}
        </ul>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label="Reaksi" className="flex flex-wrap items-center gap-2">
          {REACTIONS.map((type) => <Reaction key={type} type={type} post={post} pending={pending} onReact={react} />)}
        </div>
        {inList ? <ProfileLink to={postPath(post.postId)} className={TEXT_LINK}>{formatCount(post.replyCount)} balasan</ProfileLink> : null}
        {canEdit(post) && inList ? <ProfileLink to={editPostPath(post.postId)} className={cx(TEXT_LINK, 'min-w-11 justify-center')}>Edit{' '}<span className="sr-only">postingan nomor {post.postId}</span></ProfileLink> : null}
        {canEdit(post) && onEdit ? <button type="button" onClick={() => onEdit(post)} className={cx('mo-tint', TEXT_LINK, 'min-w-11 justify-center')}>Edit{' '}<span className="sr-only">{noun} nomor {post.postId}</span></button> : null}
        {post.isMine ? null : (
          <button type="button" onClick={() => onReport(post)} className="mo-tint focus-ring inline-flex min-h-11 items-center rounded-sm px-1 text-label text-ink-2 underline hover:text-ink sm:ml-auto">
            Laporkan{' '}<span className="sr-only">{noun} nomor {post.postId}</span>
          </button>
        )}
      </div>
      {message ? <p role="alert" className="mt-2 text-label text-loss">{message}</p> : null}
    </article>
  );
}
