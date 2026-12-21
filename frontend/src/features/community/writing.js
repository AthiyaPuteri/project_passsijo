import { getCommunityWriteApi } from '../../services/communityTransport.js';
import { getCommunityApi } from '../../services/readTransport.js';
import { saysTheSame } from '../../utils/postContract.js';

/**
 * Sends what the customer wrote: each write ONCE, never repeated by itself.
 *
 * Writing a post or a reply has no idempotency key in the contract, so when the answer got lost the only safe thing is to LOOK: is my text there, as a post that was not on the screen before? That is a CANDIDATE
 * (Batch 20c, COM-03): the same words can come from an earlier attempt, another tab or a copy, so a match is NOT proof that THIS send succeeded. The failure stays uncertain, either way; a candidate only marks it
 * (`candidatePostId`) so the customer is told "look at the one that is there" instead of "look". Nothing is repeated, nothing is opened for the customer, and the text stays in the form.
 */

/** How many of the newest posts are looked at. */
const NEWEST = 20;

async function createOnce({ create, look, sent, shown }) {
  try {
    return await create();
  } catch (error) {
    if (!error?.outcomeUncertain) throw error;
    const found = await look().then(
      ({ posts }) => posts.find((post) => post.isMine && !shown.includes(post.postId) && saysTheSame(post, sent)),
      () => undefined,
    );
    if (found) error.candidatePostId = found.postId; // evidence, not proof: the failure is still outcomeUncertain
    throw error;
  }
}

/** @param {{ post: object, shown: number[], generation: number }} options post: see checkPostInput; shown: the posts that were there before */
export const sendPost = ({ post, shown, generation }) =>
  createOnce({
    create: () => getCommunityWriteApi().createPost({ post, generation }),
    look: () => getCommunityApi().listFeed({ scope: 'all', page: 1, pageSize: NEWEST }),
    sent: post,
    shown,
  });

/** @param {{ postId: number, reply: object, shown: number[], lastPage: number, pageSize: number, generation: number }} options lastPage: where a new reply would stand (oldest first) */
export const sendReply = ({ postId, reply, shown, lastPage, pageSize, generation }) =>
  createOnce({
    create: () => getCommunityWriteApi().createReply({ postId, reply, generation }),
    look: () => getCommunityApi().listReplies({ postId, page: lastPage, pageSize }),
    sent: reply,
    shown,
  });

/**
 * An edit names the revision it started from, so it can not be saved twice. Was it refused because the post has moved on, or did its answer get lost, then the post is read again: when it already says what was
 * sent, the edit was saved.
 * @returns {Promise<{ saved: object } | { conflict: true, latest: object | null }>} a conflict is never solved here: the customer decides what happens to which text
 */
export async function sendEdit({ from, post, generation }) {
  try {
    return { saved: await getCommunityWriteApi().editPost({ postId: from.postId, revisionNo: from.revisionNo, post, generation }) };
  } catch (error) {
    const conflict = error?.code === 'REVISION_CONFLICT';
    if (!conflict && !error?.outcomeUncertain) throw error;
    const latest = await getCommunityApi().getPost({ postId: from.postId }).catch(() => null);
    if (latest !== null && latest.revisionNo > from.revisionNo && saysTheSame(latest, post)) return { saved: latest };
    if (conflict) return { conflict: true, latest };
    throw error;
  }
}
