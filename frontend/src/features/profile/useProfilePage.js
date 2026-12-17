import { useMemo, useState } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getCommunityWriteApi } from '../../services/communityTransport.js';
import { getProfileApi } from '../../services/readTransport.js';
import { profileSection, useAuthContext, useOwnProfile } from './useOwnProfile.js';
import { usePostPage } from './usePosts.js';
import { useWrites } from './useWrites.js';

/** Posts of one page of a profile (the contract allows 1..100). */
export const POSTS_PAGE_SIZE = 5;

/** What both pages share once there is a profile: its posts (GET /profiles/{handle}/posts) and what can be done there. */
function useProfileParts(profile, page) {
  const person = profile.status === 'ready' ? profile.data : null;
  const handle = person?.handle ?? null;
  const refreshProfile = profile.retry;
  const { pending, messages, run, clearMessages } = useWrites(refreshProfile);
  const { section: postsRead, react, refresh: refreshPosts } = usePostPage({
    key: `profile:posts:${handle}:${page}`,
    load: (which) => getProfileApi().listProfilePosts({ handle, pageSize: POSTS_PAGE_SIZE, ...which }),
    page,
    enabled: handle !== null,
    run,
  });

  // What a change answered, shown until the next read of the same thing says it itself.
  const [relation, setRelation] = useState({ of: null, value: null });
  const relationNow = person !== null && relation.of === person ? relation.value : (person?.relation ?? null);
  const posts = relationNow?.blocking ? { ...postsRead, data: null, status: 'blocked' } : postsRead;

  const actions = useMemo(() => {
    const api = getCommunityWriteApi();
    const relate = async (name, send) => {
      const result = await run(name, send);
      if (result.ok) {
        setRelation({ of: person, value: result.answer });
        refreshProfile(); // the numbers
      }
      return result;
    };
    return {
      pending,
      messages,
      clearMessages,
      follow: (on) => relate('follow', (generation) => api.setFollow({ handle, on, generation })),
      block: (on) =>
        relate('block', async (generation) => {
          const answer = await api.setBlock({ handle, on, generation });
          if (!on) await refreshPosts(); // the posts come back together with the open block
          return answer;
        }),
      react,
      report: (report) => run('report', (generation) => api.reportPost({ ...report, generation })),
      save: async (body) => {
        const result = await run('save', (generation) => api.saveProfile({ ...body, generation }));
        if (result.ok) await refreshProfile();
        return result;
      },
    };
  }, [pending, messages, clearMessages, run, person, handle, react, refreshProfile, refreshPosts]);

  return { profile: person === null ? profile : { ...profile, data: { ...person, relation: relationNow } }, posts, actions };
}

/** My own profile page. @param {{ page: number }} options */
export function useOwnProfilePage({ page }) {
  return useProfileParts(useOwnProfile(), page);
}

/** The public page of one handle (GET /profiles/{handle}). @param {{ handle: string, page: number }} options */
export function usePublicProfilePage({ handle, page }) {
  const who = useAuthContext();
  const read = useReadResource(({ signal }) => getProfileApi().getProfile({ handle, signal }), { key: `profile:${handle}`, ...who });
  return useProfileParts(profileSection(read, 'notFound'), page);
}
