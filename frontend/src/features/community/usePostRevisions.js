import { useReadResource } from '../../hooks/useReadResource.js';
import { getPostRevisionsApi } from '../../services/readTransport.js';
import { useAuthContext } from '../profile/useOwnProfile.js';

/**
 * The history of one post (Batch 20c): GET /posts/{postId}/revisions, read ONLY when `enabled` (the customer opened the history), keyed by the post and by the authentication generation. Another post, another session or
 * closing it aborts the read and clears the data; an answer for another session is dropped. No timer, no polling, no cache, nothing in browser storage; `retry` is the only way to ask again.
 * A 404 (no such post, or one this reader may not open) says nothing more: `status: 'gone'`.
 *
 * @param {{ postId: number, enabled: boolean }} options
 */
export function usePostRevisions({ postId, enabled }) {
  const who = useAuthContext();
  const read = useReadResource(({ signal }) => getPostRevisionsApi().listRevisions({ postId, signal }), { key: `post-revisions:${postId}`, enabled, ...who });
  const base = { retry: read.refresh, retrying: read.isLoading && read.error !== null, stale: read.isStale, error: read.error, data: read.data };
  if (read.hasLoaded) return { ...base, status: 'ready' };
  if (read.error?.code === 'POST_NOT_FOUND') return { ...base, status: 'gone' };
  if (read.error) return { ...base, status: 'error' };
  return { ...base, status: enabled ? 'loading' : 'idle' };
}
