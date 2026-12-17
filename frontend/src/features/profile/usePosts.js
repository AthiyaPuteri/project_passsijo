import { useCallback, useMemo, useState } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getCommunityWriteApi } from '../../services/communityTransport.js';
import { useAuthContext } from './useOwnProfile.js';

/**
 * What the server answered to a change of a post (a reaction, an edit), laid over what was read before. It belongs to that one read: the next read says it itself.
 * @param {object | null} source the data the posts came from
 * @param {(name: string, send: Function) => Promise<{ ok: boolean, answer?: any, error?: any }>} run see useWrites
 */
export function usePostAnswers(source, run) {
  const [answers, setAnswers] = useState({ of: null, byPost: {} });
  const keep = useCallback((postId, answer) => setAnswers((current) => {
    const byPost = current.of === source ? current.byPost : {};
    return { of: source, byPost: { ...byPost, [postId]: { ...byPost[postId], ...answer } } };
  }), [source]);
  const react = useCallback(async (post, type) => {
    const result = await run(`post:${post.postId}`, (generation) => getCommunityWriteApi().setReaction({ postId: post.postId, type, generation }));
    if (result.ok) keep(post.postId, { reactions: result.answer.reactions, myReaction: result.answer.myReaction });
    return result;
  }, [run, keep]);
  const withAnswer = useCallback((post) => (answers.of === source && answers.byPost[post.postId] ? { ...post, ...answers.byPost[post.postId] } : post), [answers, source]);
  return { keep, react, withAnswer };
}

/**
 * One page of posts (of a profile, the feed, or the replies to a post) as the state a screen draws, and the reactions to them.
 *
 * @param {object} options
 * @param {string} options.key what is read, the page included
 * @param {(args: { page: number, signal: AbortSignal }) => Promise<{ posts: object[], pageSize: number, total: number }>} options.load
 * @param {number} options.page
 * @param {boolean} [options.enabled]
 * @param {Function} options.run see useWrites
 */
export function usePostPage({ key, load, page, enabled = true, run }) {
  const who = useAuthContext();
  const { data: answer, error, isLoading, isStale, hasLoaded, refresh } = useReadResource(({ signal }) => load({ page, signal }), { key, enabled, ...who });
  const { keep, react, withAnswer } = usePostAnswers(answer, run);

  const section = useMemo(() => {
    const base = { data: null, error, retry: refresh, retrying: isLoading && error !== null, stale: isStale };
    if (!hasLoaded) return { ...base, status: error ? 'error' : 'loading' };
    const { posts, pageSize, total } = answer;
    const from = (page - 1) * pageSize + 1;
    const data = { posts: posts.map(withAnswer), page, pageCount: Math.max(1, Math.ceil(total / pageSize)), total, from, to: from - 1 + posts.length };
    if (posts.length > 0) return { ...base, status: 'ready', data };
    return { ...base, status: 'empty', reason: total === 0 ? 'none' : 'range', data };
  }, [answer, error, isLoading, isStale, hasLoaded, refresh, withAnswer, page]);

  return { section, react, keep, refresh };
}
