import { http } from 'msw';
import { feed } from '../data/index.js';
import { apiPath, clone, jsonResponse, paginate, readPagination, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';

/**
 * GET /api/v1/feed?page&pageSize -> { data: [CommunityPost], page, pageSize, total, scope }, published top-level posts, newest first.
 * Reading only: writing a post is not mocked.
 */
export const communityHandlers = [
  http.get(
    apiPath('/feed'),
    withScenario('community', ({ request, empty }) => {
      const search = new URL(request.url).searchParams;
      const pagination = readPagination(search);
      if (pagination.details) return validationError(pagination.details);
      return jsonResponse({ ...paginate(empty ? [] : clone(feed), pagination), scope: search.get('scope') ?? 'all' });
    }),
  ),
];
