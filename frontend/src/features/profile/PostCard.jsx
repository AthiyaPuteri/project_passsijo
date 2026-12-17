import { StatusBadge, Timestamp } from '../../components/index.js';
import { cx } from '../../utils/cx.js';
import { REACTIONS } from '../../utils/profileContract.js';
import { ProfileLink, TEXT_LINK } from './ProfileLink.jsx';
import { formatCount, REACTION_WORDS, RESEARCH_WORDS } from './profileModel.js';

/** The parts of a post that stand apart from its text, so a claim, its evidence and the interest of the writer are never mixed up (FE guide §16). */
const SECTIONS = [['thesis', 'Tesis'], ['evidenceText', 'Bukti'], ['riskStatement', 'Risiko'], ['investmentHorizon', 'Jangka waktu'], ['conflictDisclosure', 'Kepentingan penulis']];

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

/**
 * One published post on a profile page. Every text is the writer's and is drawn as plain text. Sponsorship and the writer's interest are always shown when there are any.
 *
 * @param {object} props
 * @param {object} props.post utils/profileContract.js
 * @param {boolean} props.pending a reaction to this post is on its way
 * @param {string | undefined} props.message why the last reaction failed
 * @param {((post: object, type: string | null) => void) | null} props.onReact null: the viewer can not react (no profile of their own); the numbers stay
 * @param {(post: object) => void} props.onReport
 */
export function PostCard({ post, pending, message, onReact, onReport }) {
  const titleId = `postingan-${post.postId}`;
  const sections = SECTIONS.filter(([key]) => post[key]);
  return (
    <article aria-labelledby={titleId} className="min-w-0 border-b border-line py-6 first:pt-4 last:border-b-0 last:pb-0">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-ink-2">
        {post.publishedAt ? <Timestamp value={post.publishedAt} /> : null}
        {post.edited ? <span>Diedit</span> : null}
        {post.sponsored ? <StatusBadge tone="menunggu">{post.sponsorName ? `Disponsori oleh ${post.sponsorName}` : 'Bersponsor'}</StatusBadge> : null}
      </p>
      <h3 id={titleId} className={post.title ? 'mt-2 break-words text-sub font-bold text-ink' : 'sr-only'}>{post.title ?? `Postingan nomor ${post.postId}`}</h3>
      <p className="mt-2 max-w-col-major whitespace-pre-line break-words text-body text-ink">{post.body}</p>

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
              {link.documentId ? <ProfileLink to={`/app/research/${link.documentId}`} className={TEXT_LINK}>{link.title}</ProfileLink> : <span className="inline-flex min-h-11 items-center">tidak lagi tersedia</span>}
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
          {REACTIONS.map((type) => <Reaction key={type} type={type} post={post} pending={pending} onReact={onReact} />)}
        </div>
        <ProfileLink to={`/app/community/posts/${post.postId}`} className={TEXT_LINK}>{formatCount(post.replyCount)} balasan</ProfileLink>
        {post.isMine ? null : (
          <button type="button" onClick={() => onReport(post)} className="mo-tint focus-ring inline-flex min-h-11 items-center rounded-sm px-1 text-label text-ink-2 underline hover:text-ink sm:ml-auto">
            Laporkan{' '}<span className="sr-only">postingan nomor {post.postId}</span>
          </button>
        )}
      </div>
      {message ? <p role="alert" className="mt-2 text-label text-loss">{message}</p> : null}
    </article>
  );
}
