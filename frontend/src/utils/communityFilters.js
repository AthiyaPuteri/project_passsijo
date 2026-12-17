import { parsePageParam } from './pageParam.js';
import { isTopicSlug } from './postContract.js';

/**
 * What the feed shows, as the ADDRESS holds it: `?scope=following&topic=perbankan&page=2`. Only what the contract of GET /feed supports. A value that can not be one is treated as absent.
 * @param {URLSearchParams} params
 * @returns {{ scope: 'all' | 'following', topic: string | null, page: number }}
 */
export function parseCommunityFilters(params) {
  const topic = params.get('topic');
  return { scope: params.get('scope') === 'following' ? 'following' : 'all', topic: isTopicSlug(topic) ? topic : null, page: parsePageParam(params.get('page')) };
}

/** The address for a filter: the plain feed has the plain address. */
export function communitySearch({ scope = 'all', topic = null, page = 1 } = {}) {
  return { ...(scope === 'following' ? { scope } : {}), ...(topic !== null ? { topic } : {}), ...(page > 1 ? { page: String(page) } : {}) };
}
