import { AppError, ERROR_CODES } from './appError.js';
import { normalizeMyProfile, normalizeReactions, normalizeRelation } from '../utils/profileContract.js';

/**
 * What a customer can CHANGE from the profile screens, one function per route of the contract:
 *
 *   saveProfile    PUT /me/profile                                   create or change my profile
 *   setFollow      PUT | DELETE /profiles/{handle}/follow
 *   setBlock       PUT | DELETE /profiles/{handle}/block              a block also ends follows, both ways
 *   setReaction    PUT | DELETE /posts/{id}/reaction                  one reaction per post; null takes it away
 *   reportPost     POST /posts/{id}/reports                           names the revision the customer saw
 *
 * Each call is sent ONCE: the transport never refreshes or replays a write. All of them can be sent again by the customer without doing anything twice (the server keeps one relation, one reaction
 * and one report per revision). `generation` ties a call to the session it was started in.
 *
 * @param {{ put: Function, post: Function, delete: Function }} transport the app transport narrowed to these three (services/communityTransport.js)
 */
export function createCommunityWriteApi(transport) {
  async function send(call, normalize) {
    const { data } = await call();
    try {
      return normalize(data);
    } catch (cause) {
      throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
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
    saveProfile: ({ handle, displayName, bio, generation }) => send(() => transport.put('/me/profile', { handle, displayName, bio }, options(generation)), normalizeMyProfile),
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
  });
}
