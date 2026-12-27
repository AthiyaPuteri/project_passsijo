import { useEffect, useMemo, useRef, useState } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getCommunityWriteApi } from '../../services/communityTransport.js';
import { getCommunityApi, getMarketApi } from '../../services/readTransport.js';
import { useAuthContext, useMyProfile } from '../profile/useOwnProfile.js';
import { deletePost, usePostAnswers, usePostPage } from '../profile/usePosts.js';
import { useWrites } from '../profile/useWrites.js';
import { useTopics } from './useCommunityPage.js';
import { sendEdit, sendReply } from './writing.js';

/** Replies of one page (the contract allows 1..100). */
export const REPLIES_PAGE_SIZE = 10;

/** The server no longer shows the post: taken down, hidden, or never there. The answer is the same on purpose. */
const isGone = (error) => error?.code === 'POST_NOT_FOUND' || error?.code === 'POST_NOT_PUBLISHED';

/** The stocks a post names, with the page of each (GET /instruments). A stock that is not found keeps its code. */
function useStocks(symbols) {
  const who = useAuthContext();
  const { data } = useReadResource(({ signal }) => getMarketApi().listInstruments({ page: 1, pageSize: 100, signal }), { key: 'community:stocks', enabled: symbols.length > 0, ...who });
  return symbols.map((symbol) => data?.items.find((item) => item.symbol === symbol) ?? { symbol, name: null, instrumentId: null });
}

/**
 * The page of one post or reply (GET /posts/{id}), one page of its replies (GET /posts/{id}/replies, oldest first) and what can be done here. A post that is taken away while it is open leaves the screen with
 * the first answer that says so, whichever answer that is.
 *
 * @param {{ postId: number, page: number, editing: boolean, withReplies?: boolean }} options `withReplies: false`: only the post (the edit popup), its replies are not read
 */
export function usePostDetail({ postId, page, editing, withReplies = true }) {
  const who = useAuthContext();
  const me = useMyProfile();
  const topics = useTopics({ enabled: editing });
  const { pending, messages, run, clearMessages } = useWrites(me.retry);
  const uploads = useRef(0);
  const [deleted, setDeleted] = useState(false); // by me, here: the page then says so

  const read = useReadResource(({ signal }) => getCommunityApi().getPost({ postId, signal }), { key: `post:${postId}`, ...who });
  const { keep: keepPost, react: reactToPost, withAnswer } = usePostAnswers(read.data, run);
  const refreshPost = read.refresh;
  const gone = deleted || isGone(read.error);
  const post = read.data === null || gone ? null : withAnswer(read.data);
  const stocks = useStocks(post?.symbols ?? []);

  const { section: replies, react: reactToReply, remove: removeReply, keep: keepReply, refresh: refreshReplies } = usePostPage({
    key: `replies:${postId}:${page}`,
    load: (which) => getCommunityApi().listReplies({ postId, pageSize: REPLIES_PAGE_SIZE, ...which }),
    page,
    enabled: withReplies && post !== null && post.parentPostId === null, // a reply has no replies
    run,
  });
  const repliesSayGone = isGone(replies.error);
  useEffect(() => {
    if (repliesSayGone) refreshPost();
  }, [repliesSayGone, refreshPost]);

  const shown = replies.data?.posts;
  const total = replies.data?.total ?? 0;
  const actions = useMemo(() => ({
    pending,
    messages,
    clearMessages,
    react: async (target, type) => {
      const isThisPost = target.postId === postId;
      const result = await (isThisPost ? reactToPost : reactToReply)(target, type);
      if (isGone(result.error)) (isThisPost ? refreshPost : refreshReplies)();
      return result;
    },
    remove: async (target) => {
      if (target.postId !== postId) return removeReply(target);
      const result = await deletePost(run, postId);
      if (result.ok) setDeleted(true);
      return result;
    },
    report: (report) => run('report', (generation) => getCommunityWriteApi().reportPost({ ...report, generation })),
    /** Uploads a picture for a post; each upload has its own name, so a second choice is not refused while the first is on its way. */
    upload: (file) => run(`upload:${(uploads.current += 1)}`, (generation) => getCommunityWriteApi().uploadFile({ file, generation })),
    /** @returns the result, with the page a new reply stands on */
    reply: async (reply) => {
      const lastPage = Math.max(1, Math.ceil((total + 1) / REPLIES_PAGE_SIZE));
      const result = await run('reply', (generation) => sendReply({ postId, reply, shown: (shown ?? []).map((item) => item.postId), lastPage, pageSize: REPLIES_PAGE_SIZE, generation }));
      if (isGone(result.error)) refreshPost();
      else if ((result.ok && lastPage === page) || result.error?.outcomeUncertain) refreshReplies();
      return { ...result, page: lastPage };
    },
    /** @param {object} from the version the edit started from: this post, or one of its replies */
    edit: async (text, from) => {
      const result = await run(`edit:${from.postId}`, (generation) => sendEdit({ from, post: text, generation }));
      if (!result.ok) return result;
      if (result.answer.conflict) return { ok: false, conflict: true, latest: result.answer.latest };
      (from.postId === postId ? keepPost : keepReply)(from.postId, result.answer.saved);
      return { ok: true, answer: result.answer.saved };
    },
  }), [pending, messages, clearMessages, run, postId, page, total, shown, reactToPost, reactToReply, removeReply, refreshPost, refreshReplies, keepPost, keepReply]);

  const status = gone ? 'gone' : read.hasLoaded ? 'ready' : read.error ? 'error' : 'loading';
  return { me, topics, stocks, post: { status, deleted, data: post, error: read.error, stale: read.isStale, retry: refreshPost, retrying: read.isLoading && read.error !== null }, replies, actions };
}
