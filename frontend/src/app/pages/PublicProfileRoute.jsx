import { Link, useParams, useSearchParams } from 'react-router';
import { ProfileLinkContext } from '../../features/profile/profileLinks.js';
import { ProfilePage } from '../../features/profile/ProfilePage.jsx';
import { usePublicProfilePage } from '../../features/profile/useProfilePage.js';
import { parsePageParam } from '../../utils/pageParam.js';
import { isProfileHandle } from '../../utils/profileContract.js';
import { NotFoundPage } from './NotFoundPage.jsx';

const renderLink = (props) => <Link {...props} />;

function Profile({ handle }) {
  const [params, setParams] = useSearchParams();
  const data = usePublicProfilePage({ handle, page: parsePageParam(params.get('page')) });
  return (
    <ProfileLinkContext.Provider value={renderLink}>
      <ProfilePage {...data} onPageChange={(page) => setParams(page > 1 ? { page: String(page) } : {})} />
    </ProfileLinkContext.Provider>
  );
}

/** Route element of /app/community/profiles/:handle. The handle is checked before anything is read (an impossible one is the 404 page), and the page is keyed by it, so another profile starts clean. */
export function PublicProfileRoute() {
  const { handle } = useParams();
  if (!isProfileHandle(handle)) return <NotFoundPage />;
  return <Profile key={handle} handle={handle} />;
}
