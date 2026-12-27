import { PostCard } from './PostCard.jsx';
import { PostSection } from './PostSection.jsx';
import { useT } from '../../i18n/index.js';
import { PROFILE_MESSAGES } from './profileMessages.js';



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
 * @param {(post: object) => void} props.onDelete
 */
export function ProfilePosts({ section, isMe, canReact, actions, onPageChange, onReport, onDelete }) {
  const t = useT(PROFILE_MESSAGES);
  const BLOCKED = { title: t('posts.blocked'), description: t('posts.blockedText') };
  const NONE_OF_MINE = { title: t('posts.noneMine'), description: t('posts.noneMineText') };
  const NONE = { title: t('posts.none') };
  return (
    <PostSection
      id="postingan-title"
      title={t('posts.title')}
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
          onDelete={onDelete}
        />
      )}
    />
  );
}
