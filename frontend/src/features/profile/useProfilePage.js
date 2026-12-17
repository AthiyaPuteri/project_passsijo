import { useCallback, useMemo, useRef, useState } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getCommunityWriteApi } from '../../services/communityTransport.js';
import { getProfileApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeWriteError } from './profileModel.js';
import { profileSection, useAuthContext, useOwnProfile } from './useOwnProfile.js';

/** Posts of one page of a profile (the contract allows 1..100). */
export const POSTS_PAGE_SIZE = 5;

/**
 * Sends the changes of a profile page, each at most once at a time (a second press while one is on its way does nothing), and keeps what is pending and what failed, by name.
 * Nothing is shown as done before the server says so. A write is never sent again by itself (ADR 0005, D-1): when the sign-in had run out, `renew` reads something (a read renews it) and the customer is asked
 * to press once more.
 */
function useWrites(renew) {
  const [state, setState] = useState({ pending: {}, messages: {} });
  const running = useRef(new Set());

  const run = useCallback(async (name, send) => {
    if (running.current.has(name)) return { ok: false, error: null };
    running.current.add(name);
    const settle = (pending, message) => setState((current) => ({ pending: { ...current.pending, [name]: pending }, messages: { ...current.messages, [name]: message } }));
    settle(true, undefined);
    try {
      const answer = await send(useAuthStore.getState().generation);
      settle(false, undefined);
      return { ok: true, answer };
    } catch (error) {
      if (error?.code === 'TOKEN_EXPIRED') await renew();
      settle(false, describeWriteError(error));
      return { ok: false, error };
    } finally {
      running.current.delete(name);
    }
  }, [renew]);

  const clearMessages = useCallback(() => setState((current) => ({ ...current, messages: {} })), []);
  return { pending: state.pending, messages: state.messages, run, clearMessages };
}

/** What both pages share once there is a profile: its posts (GET /profiles/{handle}/posts) and what can be done there. */
function useProfileParts(profile, page) {
  const who = useAuthContext();
  const person = profile.status === 'ready' ? profile.data : null;
  const handle = person?.handle ?? null;
  const postsRead = useReadResource(({ signal }) => getProfileApi().listProfilePosts({ handle, page, pageSize: POSTS_PAGE_SIZE, signal }), { key: `profile:posts:${handle}:${page}`, enabled: handle !== null, ...who });
  const refreshProfile = profile.retry;
  const refreshPosts = postsRead.refresh;
  const { pending, messages, run, clearMessages } = useWrites(refreshProfile);

  // What a change answered, shown until the next read of the same thing says it itself.
  const [relation, setRelation] = useState({ of: null, value: null });
  const [reactions, setReactions] = useState({ of: null, byPost: {} });
  const relationNow = person !== null && relation.of === person ? relation.value : (person?.relation ?? null);
  const postsData = postsRead.data;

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
      react: async (post, type) => {
        const result = await run(`post:${post.postId}`, (generation) => api.setReaction({ postId: post.postId, type, generation }));
        if (result.ok) setReactions((current) => ({ of: postsData, byPost: { ...(current.of === postsData ? current.byPost : {}), [post.postId]: result.answer } }));
        return result;
      },
      report: (report) => run('report', (generation) => api.reportPost({ ...report, generation })),
      save: async (body) => {
        const result = await run('save', (generation) => api.saveProfile({ ...body, generation }));
        if (result.ok) await refreshProfile();
        return result;
      },
    };
  }, [pending, messages, clearMessages, run, person, handle, postsData, refreshProfile, refreshPosts]);

  const { error, isLoading, isStale, hasLoaded } = postsRead;
  const posts = useMemo(() => {
    const base = { data: null, error, retry: refreshPosts, retrying: isLoading && error !== null, stale: isStale };
    if (relationNow?.blocking) return { ...base, status: 'blocked' };
    if (!hasLoaded) return { ...base, status: error ? 'error' : 'loading' };
    const { posts: items, pageSize, total } = postsData;
    const changed = reactions.of === postsData ? reactions.byPost : {};
    const data = {
      posts: items.map((post) => (changed[post.postId] ? { ...post, reactions: changed[post.postId].reactions, myReaction: changed[post.postId].myReaction } : post)),
      page,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
      total,
      from: (page - 1) * pageSize + 1,
      to: (page - 1) * pageSize + items.length,
    };
    if (items.length > 0) return { ...base, status: 'ready', data };
    return { ...base, status: 'empty', reason: total === 0 ? 'none' : 'range', data };
  }, [error, isLoading, isStale, hasLoaded, refreshPosts, postsData, reactions, relationNow, page]);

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
