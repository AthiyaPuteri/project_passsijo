import { useReadResource } from '../../hooks/useReadResource.js';
import { getResearchApi } from '../../services/readTransport.js';
import { MAX_RESEARCH_PAGE_SIZE } from '../../utils/researchContract.js';
import { useAuthContext } from '../profile/useOwnProfile.js';

/**
 * The research a post can cite (GET /research): a post is public, so only the current version of a document everyone may read.
 * shortcut: the newest 100 documents, add a search when there are more.
 */
export function useCitableResearch() {
  const who = useAuthContext();
  const { data, error, hasLoaded, isLoading, refresh } = useReadResource(({ signal }) => getResearchApi().listResearch({ pageSize: MAX_RESEARCH_PAGE_SIZE, signal }), { key: 'community:citable', ...who });
  const list = (data?.items ?? []).filter((item) => item.accessClass === 'PUBLIC' && item.currentVersion !== null).map(({ documentId, title, currentVersion }) => ({ documentId, title, versionNo: currentVersion.versionNo }));
  return { list, failed: error !== null && !hasLoaded, retry: refresh, retrying: isLoading && error !== null };
}
