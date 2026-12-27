import { useMemo, useRef } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getCommunityWriteApi } from '../../services/communityTransport.js';
import { getCommunityApi, getResearchApi } from '../../services/readTransport.js';
import { useAuthContext, useMyProfile } from '../profile/useOwnProfile.js';
import { usePostPage } from '../profile/usePosts.js';
import { useWrites } from '../profile/useWrites.js';
import { sendPost } from './writing.js';

/** Posts of one page of the feed (the contract allows 1..100). */
export const FEED_PAGE_SIZE = 10;

/** The topics a post can have (GET /community/topics). Without them the rest of the page works. @param {{ enabled?: boolean }} [options] */
export function useTopics({ enabled = true } = {}) {
  const who = useAuthContext();
  const { data, error, hasLoaded, isLoading, refresh } = useReadResource(({ signal }) => getCommunityApi().listTopics({ signal }), { key: 'community:topics', enabled, ...who });
  return { list: data ?? [], failed: error !== null && !hasLoaded, retry: refresh, retrying: isLoading && error !== null };
}

/**
 * The community page: one page of the feed (GET /feed), the topics to choose from, the research posts cite most (GET /research/most-cited), whether I have a profile (nobody writes or reacts without one), and what can be done here. The server filters and pages.
 * @param {{ scope: 'all' | 'following', topic: string | null, page: number }} options
 */
export function useCommunityPage({ scope, topic, page }) {
  const me = useMyProfile();
  const topics = useTopics();
  const { pending, messages, run, clearMessages } = useWrites(me.retry);
  const uploads = useRef(0);
  const who = useAuthContext();
  const cited = useReadResource(({ signal }) => getResearchApi().listMostCited({ signal }), { key: 'community:cited', ...who });
  const { section: feed, react, remove, refresh } = usePostPage({
    key: `feed:${scope}:${topic}:${page}`,
    load: (which) => getCommunityApi().listFeed({ scope, topic, pageSize: FEED_PAGE_SIZE, ...which }),
    page,
    run,
    keepPrevious: true,
  });

  const shown = feed.data?.posts;
  const actions = useMemo(() => ({
    pending,
    messages,
    clearMessages,
    react,
    remove,
    report: (report) => run('report', (generation) => getCommunityWriteApi().reportPost({ ...report, generation })),
    /** Uploads a picture or a PDF for a post; each upload has its own name, so a second choice is not refused while the first is on its way. */
    upload: (file) => run(`upload:${(uploads.current += 1)}`, (generation) => getCommunityWriteApi().uploadFile({ file, generation })),
    write: async (post) => {
      const result = await run('write', (generation) => sendPost({ post, shown: (shown ?? []).map(({ postId }) => postId), generation }));
      if (result.ok || result.error?.outcomeUncertain) refresh(); // shows it, or helps to look for it
      return result;
    },
  }), [pending, messages, clearMessages, react, remove, run, shown, refresh]);

  return { me, topics, feed, cited, actions };
}
