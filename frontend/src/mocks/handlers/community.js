import { http } from 'msw';
import { FEED_SCOPES, isTopicSlug } from '../../utils/postContract.js';
import { isProfileHandle } from '../../utils/profileContract.js';
import { editPost, listTopics, profileExists, readMyProfile, readPost, readProfile, reportPost, saveMyProfile, setReaction, setRelation, visiblePosts, visibleReplies, writePost } from '../communityState.js';
import { USER_ID } from '../data/anchor.js';
import { apiPath, fieldIssue, jsonResponse, notFound, paginate, parseId, readPagination, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';
import { authenticateBearer } from './bearer.js';

/**
 * The community routes the customer screens use (contract: backend/docs/openapi.yaml, tag Community):
 *
 *   GET  /feed?scope&topic&page&pageSize           published top-level posts, newest first
 *   GET  /community/topics
 *   POST /posts, GET and PUT /posts/{id}           write, read and edit a post or reply (the contract has no route that deletes one)
 *   GET, POST /posts/{id}/replies                  oldest first; answer a post
 *   GET  /me/profile, PUT /me/profile              my profile (404 until there is one); create or change it
 *   GET  /profiles/{handle}, /profiles/{handle}/posts
 *   PUT, DELETE /profiles/{handle}/follow, /profiles/{handle}/block, /posts/{id}/reaction
 *   POST /posts/{id}/reports
 *
 * Attachments, research links and the history of a post are not mocked for writing. What changes is kept in src/mocks/communityState.js.
 * Like the other business handlers these refuse nobody for a missing token; when the token names a mock session, the answers are that user's, otherwise those of the dataset's customer.
 */
const callerOf = (request) => authenticateBearer(request).userId ?? USER_ID;

const bodyOf = async (request) => {
  try {
    return await request.json();
  } catch {
    return null;
  }
};

/** A handler of one profile or one post: the id in the path is checked first. */
const onProfile = (resolve) =>
  withScenario('community', (info) => {
    if (!isProfileHandle(info.params.handle)) return validationError([fieldIssue('params', 'handle', 'INVALID_FORMAT', 'Not a handle.')]);
    return resolve({ ...info, userId: callerOf(info.request), handle: info.params.handle });
  });
const onPost = (resolve) =>
  withScenario('community', (info) => {
    const postId = parseId(info.params.postId);
    if (postId === null) return validationError([fieldIssue('params', 'postId', 'INVALID_VALUE', 'postId must be a positive whole number.')]);
    return resolve({ ...info, userId: callerOf(info.request), postId });
  });

export const communityHandlers = [
  http.get(
    apiPath('/feed'),
    withScenario('community', ({ request, empty }) => {
      const search = new URL(request.url).searchParams;
      const pagination = readPagination(search);
      const scope = search.get('scope') ?? 'all';
      const topic = search.get('topic');
      const details = [...(pagination.details ?? [])];
      if (!FEED_SCOPES.includes(scope)) details.push(fieldIssue('query', 'scope', 'INVALID_VALUE', 'scope must be all or following.'));
      if (topic !== null && !isTopicSlug(topic)) details.push(fieldIssue('query', 'topic', 'INVALID_VALUE', 'Not a topic.'));
      if (details.length > 0) return validationError(details);
      return jsonResponse({ ...paginate(empty ? [] : visiblePosts(callerOf(request), { topic, following: scope === 'following' }), pagination), scope });
    }),
  ),
  http.get(apiPath('/community/topics'), withScenario('community', listTopics)),

  http.post(apiPath('/posts'), withScenario('community', async ({ request }) => writePost(callerOf(request), await bodyOf(request)))),
  http.get(apiPath('/posts/:postId'), onPost(({ userId, postId }) => readPost(userId, postId))),
  http.put(apiPath('/posts/:postId'), onPost(async ({ request, userId, postId }) => editPost(userId, postId, await bodyOf(request)))),
  http.get(
    apiPath('/posts/:postId/replies'),
    onPost(({ request, userId, postId, empty }) => {
      const pagination = readPagination(new URL(request.url).searchParams);
      if (pagination.details) return validationError(pagination.details);
      const replies = visibleReplies(userId, postId);
      return replies === null ? notFound('POST_NOT_FOUND', 'Post not found.') : jsonResponse(paginate(empty ? [] : replies, pagination));
    }),
  ),
  http.post(apiPath('/posts/:postId/replies'), onPost(async ({ request, userId, postId }) => writePost(userId, await bodyOf(request), postId))),

  http.get(apiPath('/me/profile'), withScenario('community', ({ request, empty }) => (empty ? notFound('PROFILE_NOT_FOUND', 'You have no profile yet.') : readMyProfile(callerOf(request))))),
  http.put(apiPath('/me/profile'), withScenario('community', async ({ request }) => saveMyProfile(callerOf(request), await bodyOf(request)))),

  http.get(apiPath('/profiles/:handle'), onProfile(({ userId, handle }) => readProfile(userId, handle))),
  http.get(
    apiPath('/profiles/:handle/posts'),
    onProfile(({ request, userId, handle, empty }) => {
      const pagination = readPagination(new URL(request.url).searchParams);
      if (pagination.details) return validationError(pagination.details);
      if (!profileExists(handle)) return notFound('PROFILE_NOT_FOUND', 'Profile not found.');
      return jsonResponse(paginate(empty ? [] : visiblePosts(userId, { handle }), pagination));
    }),
  ),

  http.put(apiPath('/profiles/:handle/follow'), onProfile(({ userId, handle }) => setRelation(userId, handle, 'follow', true))),
  http.delete(apiPath('/profiles/:handle/follow'), onProfile(({ userId, handle }) => setRelation(userId, handle, 'follow', false))),
  http.put(apiPath('/profiles/:handle/block'), onProfile(({ userId, handle }) => setRelation(userId, handle, 'block', true))),
  http.delete(apiPath('/profiles/:handle/block'), onProfile(({ userId, handle }) => setRelation(userId, handle, 'block', false))),

  http.put(apiPath('/posts/:postId/reaction'), onPost(async ({ request, userId, postId }) => setReaction(userId, postId, (await bodyOf(request))?.type ?? 'MISSING'))),
  http.delete(apiPath('/posts/:postId/reaction'), onPost(({ userId, postId }) => setReaction(userId, postId, null))),
  http.post(apiPath('/posts/:postId/reports'), onPost(async ({ request, userId, postId }) => reportPost(userId, postId, await bodyOf(request)))),
];
