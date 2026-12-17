import { AppError, ERROR_CODES } from './appError.js';
import { isValidId } from '../utils/identifiers.js';
import { normalizeFeedPage, normalizeOnePost, normalizeReplies, normalizeTopics } from '../utils/postContract.js';

/**
 * Reads of the community, on top of the read transport (GET only):
 *
 *   listFeed      GET /feed?scope&topic&page&pageSize       ONE page of published posts, newest first
 *   listTopics    GET /community/topics
 *   getPost       GET /posts/{id}                           a post or a reply; my own in any state, with the last moderation decision
 *   listReplies   GET /posts/{id}/replies?page&pageSize     ONE page, oldest first
 *
 * A failure is the transport's AppError; an answer that is not what the contract promises, or that is about another post or page, is INVALID_RESPONSE. Nothing is kept.
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport the read transport (services/readTransport.js)
 */
export function createCommunityApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createCommunityApi needs a read transport.');

  async function read(path, normalize, { signal, query } = {}) {
    const { data } = await transport.get(path, { signal, query });
    try {
      return normalize(data);
    } catch (cause) {
      throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
    }
  }

  const postPath = (postId) => {
    if (!isValidId(postId)) throw new AppError('Not a post id.', { code: ERROR_CODES.INVALID_REQUEST });
    return `/posts/${postId}`;
  };
  const onPage = (page, normalize) => (body) => {
    const answer = normalize(body);
    if (answer.page !== page) throw new TypeError('another page');
    return answer;
  };

  return Object.freeze({
    listFeed: ({ scope = 'all', topic = null, page, pageSize, signal }) => read('/feed', onPage(page, normalizeFeedPage), { signal, query: { scope, ...(topic === null ? {} : { topic }), page, pageSize } }),
    listTopics: ({ signal } = {}) => read('/community/topics', normalizeTopics, { signal }),
    getPost: async ({ postId, signal }) => read(postPath(postId), (body) => normalizeOnePost(body, postId), { signal }),
    listReplies: async ({ postId, page, pageSize, signal }) => read(`${postPath(postId)}/replies`, onPage(page, (body) => normalizeReplies(body, postId)), { signal, query: { page, pageSize } }),
  });
}
