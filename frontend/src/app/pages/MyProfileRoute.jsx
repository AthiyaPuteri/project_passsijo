import { Link, useSearchParams } from 'react-router';
import { ProfileLinkContext } from '../../features/profile/profileLinks.js';
import { ProfilePage } from '../../features/profile/ProfilePage.jsx';
import { useOwnProfilePage } from '../../features/profile/useProfilePage.js';
import { parsePageParam } from '../../utils/pageParam.js';

const renderLink = (props) => <Link {...props} />;

/** The query of the page: page 1 and a closed form are the plain address. */
const searchOf = ({ page, editing }) => ({ ...(page > 1 ? { page: String(page) } : {}), ...(editing ? { edit: '1' } : {}) });

/** Route element of /app/profile: my community profile, with the form to make and change it (`?edit=1`) and my published posts (`?page=2`). */
export function MyProfileRoute() {
  const [params, setParams] = useSearchParams();
  const page = parsePageParam(params.get('page'));
  const editing = params.get('edit') === '1';
  const data = useOwnProfilePage({ page });
  return (
    <ProfileLinkContext.Provider value={renderLink}>
      <ProfilePage
        {...data}
        editing={editing}
        onEditingChange={(open) => setParams(searchOf({ page, editing: open }), { replace: true })}
        onPageChange={(next) => setParams(searchOf({ page: next, editing }))}
      />
    </ProfileLinkContext.Provider>
  );
}
