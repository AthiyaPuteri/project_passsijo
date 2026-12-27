import { AppError, ERROR_CODES } from './appError.js';
import { normalizeOnePost, normalizeWritten } from '../utils/postContract.js';
import { isValidId } from '../utils/identifiers.js';
import { ATTACHMENT_STATUSES, normalizeMyProfile, normalizeReactions, normalizeRelation } from '../utils/profileContract.js';

/**
 * What a customer can CHANGE in the community, one function per route of the contract:
 *
 *   saveProfile    PUT /me/profile                                   create or change my profile
 *   setFollow      PUT | DELETE /profiles/{handle}/follow
 *   setBlock       PUT | DELETE /profiles/{handle}/block              a block also ends follows, both ways
 *   setReaction    PUT | DELETE /posts/{id}/reaction                  one reaction per post; null takes it away
 *   reportPost     POST /posts/{id}/reports                           names the revision the customer saw
 *   createPost     POST /posts
 *   createReply    POST /posts/{id}/replies
 *   editPost       PUT /posts/{id}                                    a post or a reply; names the revision the edit started from
 *   deletePost     DELETE /posts/{id}                                 my post or reply; it goes for everybody
 *   uploadFile  POST /uploads                                      the raw file of a picture or a PDF; its id is then named in a post (it waits for the virus scan)
 *
 * Each call is sent ONCE: the transport never refreshes or replays a write. All but createPost and createReply can be sent again by the customer without doing anything twice (the server keeps one relation,
 * one reaction and one report per revision, and refuses an edit that started from an older revision). An upload sent twice leaves one unused file, which the server removes after a day. Those two have no idempotency key in the contract: sending one again can write it twice, so a failure
 * with `outcomeUncertain` has to be explained to the customer. `generation` ties a call to the session it was started in.
 *
 * @param {{ put: Function, post: Function, delete: Function }} transport the app transport narrowed to these three (services/communityTransport.js)
 */
export function createCommunityWriteApi(transport) {
  async function send(call, normalize) {
    const { data } = await call();
    try {
      return normalize(data);
    } catch (cause) {
      throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true, cause }); // a success status: the change was probably made
    }
  }

  const options = (generation) => ({ auth: 'bearer', generation });
  const switchOf = (path, on, generation) => () => (on ? transport.put(path, undefined, options(generation)) : transport.delete(path, options(generation)));
  const relation = (name) => ({ handle, on, generation }) =>
    send(switchOf(`/profiles/${handle}/${name}`, on, generation), (body) => {
      const answer = normalizeRelation(body);
      if (answer.handle !== handle) throw new TypeError('another profile');
      return answer;
    });

  return Object.freeze({
    saveProfile: ({ handle, displayName, bio, coverCode, generation }) => send(() => transport.put('/me/profile', { handle, displayName, bio, coverCode }, options(generation)), normalizeMyProfile),
    setFollow: relation('follow'),
    setBlock: relation('block'),

    setReaction: ({ postId, type, generation }) =>
      send(
        () => (type === null ? transport.delete(`/posts/${postId}/reaction`, options(generation)) : transport.put(`/posts/${postId}/reaction`, { type }, options(generation))),
        (body) => {
          const answer = normalizeReactions(body);
          if (answer.postId !== postId) throw new TypeError('another post');
          return answer;
        },
      ),

    reportPost: ({ postId, revisionNo, reasonCode, detail = null, generation }) =>
      send(() => transport.post(`/posts/${postId}/reports`, { revisionNo, reasonCode, detail }, options(generation)), () => true),

    createPost: ({ post, generation }) => send(() => transport.post('/posts', post, options(generation)), (body) => normalizeWritten(body, null)),
    createReply: ({ postId, reply, generation }) => send(() => transport.post(`/posts/${postId}/replies`, reply, options(generation)), (body) => normalizeWritten(body, postId)),
    deletePost: ({ postId, generation }) => send(() => transport.delete(`/posts/${postId}`, options(generation)), () => true),
    uploadFile: async ({ file, generation }) => {
      let bytes;
      try {
        bytes = await file.arrayBuffer(); // the bytes as they are now, read before anything is sent: a file that can no longer be read fails here, certainly unsent
      } catch (cause) {
        throw new AppError('The file could not be read.', { code: 'FILE_UNREADABLE', cause });
      }
      return send(() => transport.post('/uploads', bytes, { ...options(generation), headers: { 'Content-Type': file.type } }), (body) => {
        const answer = body !== null && typeof body === 'object' ? body : {};
        if (!isValidId(answer.fileId) || !ATTACHMENT_STATUSES.includes(answer.status)) throw new TypeError('not an upload');
        return { fileId: answer.fileId, status: answer.status };
      });
    },
    editPost: ({ postId, revisionNo, post, generation }) => send(() => transport.put(`/posts/${postId}`, { ...post, expectedRevisionNo: revisionNo }, options(generation)), (body) => normalizeOnePost(body, postId)),
  });
}
