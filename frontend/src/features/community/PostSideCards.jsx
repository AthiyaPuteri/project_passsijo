import { StatusBadge } from '../../components/index.js';
import { ProfileAvatar } from '../profile/ProfileAvatar.jsx';
import { OUTLINE_LINK, ProfileLink } from '../profile/ProfileLink.jsx';
import { MY_PROFILE_PATH, profilePath } from '../profile/profileLinks.js';
import { BADGE_WORDS } from '../profile/profileModel.js';
import { CARD } from './writingParts.jsx';

const WIDE_LINK = `${OUTLINE_LINK} w-full`;

/** Who wrote it. Following and blocking are on the profile itself, where the whole relation is known. */
export function AuthorCard({ post }) {
  return (
    <section aria-labelledby="penulis-title" className={CARD}>
      <h2 id="penulis-title" className="sr-only">Penulis</h2>
      <div className="flex min-w-0 items-center gap-3">
        <ProfileAvatar name={post.authorName} size="post" />
        <div className="min-w-0">
          <p className="break-words text-sub font-bold text-ink">{post.authorName}</p>
          <p className="break-all text-label text-ink-2">@{post.authorHandle}</p>
        </div>
      </div>
      {BADGE_WORDS[post.authorBadge] ? <StatusBadge tone="aktif" className="mt-3">{BADGE_WORDS[post.authorBadge]}</StatusBadge> : null}
      <ProfileLink to={post.isMine ? MY_PROFILE_PATH : profilePath(post.authorHandle)} className={`${WIDE_LINK} mt-5`}>
        <span className="mo-face">{post.isMine ? 'Buka profil saya' : 'Buka profil'}</span>
      </ProfileLink>
      {post.isMine ? null : <p className="mt-3 text-label text-ink-2">Di profilnya, Anda bisa mengikuti atau memblokir orang ini.</p>}
    </section>
  );
}

/** The stocks the post names. One that is not among the simulated stocks (any more) keeps its code and has no link. */
export function StocksCard({ stocks }) {
  return (
    <section aria-labelledby="saham-postingan-title" className={CARD}>
      <h2 id="saham-postingan-title" className="text-section text-ink">Saham di postingan ini</h2>
      <ul className="mt-4 flex flex-col gap-5">
        {stocks.map(({ symbol, name, instrumentId }) => (
          <li key={symbol}>
            <p className="text-sub font-bold text-ink">{symbol}</p>
            {name ? <p className="break-words text-label text-ink-2">{name}</p> : null}
            {instrumentId ? <ProfileLink to={`/app/market/${instrumentId}`} className={`${WIDE_LINK} mt-3`}><span className="mo-face">Buka halaman {symbol}</span></ProfileLink> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
