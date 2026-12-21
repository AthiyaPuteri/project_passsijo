import { Link, useParams, useSearchParams } from 'react-router';
import { PostDetailPage } from '../../features/community/PostDetailPage.jsx';
import { PostRevisionHistory } from '../../features/community/PostRevisionHistory.jsx';
import { usePostDetail } from '../../features/community/usePostDetail.js';
import { ProfileLinkContext } from '../../features/profile/profileLinks.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { parseRouteId } from '../../utils/identifiers.js';
import { parsePageParam } from '../../utils/pageParam.js';
import { NotFoundPage } from './NotFoundPage.jsx';

const renderLink = (props) => <Link {...props} />;

/** The query of the page: page 1 of the replies and a closed form are the plain address. */
const searchOf = ({ page, editing }) => ({ ...(page > 1 ? { page: String(page) } : {}), ...(editing ? { edit: '1' } : {}) });

function Detail({ postId }) {
  const [params, setParams] = useSearchParams();
  const page = parsePageParam(params.get('page'));
  const editing = params.get('edit') === '1';
  const data = usePostDetail({ postId, page, editing });
  return (
    <ProfileLinkContext.Provider value={renderLink}>
      <PostDetailPage
        {...data}
        editing={editing}
        history={data.post.status === 'ready' ? <PostRevisionHistory key={`${postId}:${data.post.data.revisionNo}`} postId={postId} revisionNo={data.post.data.revisionNo} /> : null}
        onEditingChange={(open) => setParams(searchOf({ page, editing: open }), { replace: true })}
        onPageChange={(next) => setParams(searchOf({ page: next, editing }))}
      />
    </ProfileLinkContext.Provider>
  );
}

/**
 * Route element of /app/community/posts/:postId: a post (or one reply), with the form to change it (`?edit=1`) and a page of its replies (`?page=2`). The id is checked before anything is read. Keyed by the
 * post and by who is signed in, so another post starts clean and nothing typed by one customer is there for the next.
 */
export function PostDetailRoute() {
  const postId = parseRouteId(useParams().postId);
  const generation = useAuthStore((state) => state.generation);
  if (postId === null) return <NotFoundPage />;
  return <Detail key={`${generation}:${postId}`} postId={postId} />;
}
