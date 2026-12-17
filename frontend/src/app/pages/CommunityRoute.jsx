import { Link, useSearchParams } from 'react-router';
import { CommunityPage } from '../../features/community/CommunityPage.jsx';
import { useCommunityPage } from '../../features/community/useCommunityPage.js';
import { ProfileLinkContext } from '../../features/profile/profileLinks.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { communitySearch, parseCommunityFilters } from '../../utils/communityFilters.js';

const renderLink = (props) => <Link {...props} />;

function Community() {
  const [params, setParams] = useSearchParams();
  const filters = parseCommunityFilters(params);
  const data = useCommunityPage(filters);
  return (
    <ProfileLinkContext.Provider value={renderLink}>
      <CommunityPage
        {...data}
        filters={filters}
        onFilter={({ scope, topic }) => setParams(communitySearch({ scope, topic }))}
        onPageChange={(page) => setParams(communitySearch({ ...filters, page }))}
      />
    </ProfileLinkContext.Provider>
  );
}

/** Route element of /app/community. What the feed shows is the address (`?scope=following&topic=jenis-order&page=2`); a new choice starts at page 1. Keyed by who is signed in, so nothing typed by one customer is there for the next. */
export function CommunityRoute() {
  return <Community key={useAuthStore((state) => state.generation)} />;
}
