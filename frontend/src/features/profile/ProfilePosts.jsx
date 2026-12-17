import { PostCard } from './PostCard.jsx';
import { PostSection } from './PostSection.jsx';

const BLOCKED = { title: 'Postingan disembunyikan.', description: 'Anda memblokir profil ini. Buka blokir untuk melihat postingannya lagi.' };
const NONE_OF_MINE = { title: 'Anda belum punya postingan.', description: 'Postingan yang sudah terbit akan tampil di sini.' };
const NONE = { title: 'Belum ada postingan yang dapat ditampilkan.' };

/**
 * The published posts of one profile, one page of the server at a time, newest first. Fetches nothing.
 *
 * @param {object} props
 * @param {object} props.section see PostSection
 * @param {boolean} props.isMe
 * @param {boolean} props.canReact the viewer has a profile of their own
 * @param {object} props.actions see useProfilePage
 * @param {(page: number) => void} props.onPageChange
 * @param {(post: object) => void} props.onReport
 */
export function ProfilePosts({ section, isMe, canReact, actions, onPageChange, onReport }) {
  return (
    <PostSection
      id="postingan-title"
      title="Postingan"
      section={section}
      empty={section.status === 'blocked' ? BLOCKED : isMe ? NONE_OF_MINE : NONE}
      onPageChange={onPageChange}
      renderPost={(post) => (
        <PostCard
          key={post.postId}
          post={post}
          pending={actions.pending[`post:${post.postId}`] === true}
          message={actions.messages[`post:${post.postId}`]}
          onReact={canReact ? actions.react : null}
          onReport={onReport}
        />
      )}
    />
  );
}
