import { AppError, ERROR_CODES } from './appError.js';
import { isValidId } from '../utils/identifiers.js';
import { normalizeRevisions } from '../utils/revisionContract.js';

/**
 * The history of a post (Batch 20c): GET /posts/{id}/revisions, on top of the read transport (GET only). One read, nothing kept. A failure is the transport's AppError; an answer that is not what the contract promises,
 * or is about another post, is INVALID_RESPONSE. A dedicated file so the Community service of the earlier batches stays as it was.
 *
 * @param {{ get: (path: string, options?: object) => Promise<{ data: unknown }> }} transport the read transport (services/readTransport.js)
 */
export function createPostRevisionsApi(transport) {
  if (!transport || typeof transport.get !== 'function') throw new TypeError('createPostRevisionsApi needs a read transport.');
  return Object.freeze({
    async listRevisions({ postId, signal }) {
      if (!isValidId(postId)) throw new AppError('Not a post id.', { code: ERROR_CODES.INVALID_REQUEST });
      const { data } = await transport.get(`/posts/${postId}/revisions`, { signal });
      try {
        return normalizeRevisions(data, postId);
      } catch (cause) {
        throw new AppError('The answer could not be read.', { code: ERROR_CODES.INVALID_RESPONSE, cause });
      }
    },
  });
}
