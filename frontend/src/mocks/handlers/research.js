import { http } from 'msw';
import { research } from '../data/index.js';
import { apiPath, clone, jsonResponse, paginate, readPagination, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';

/** GET /api/v1/research?page&pageSize -> { data: [ResearchListItem], page, pageSize, total }, newest publication first. Reading only. */
export const researchHandlers = [
  http.get(
    apiPath('/research'),
    withScenario('research', ({ request, empty }) => {
      const pagination = readPagination(new URL(request.url).searchParams);
      if (pagination.details) return validationError(pagination.details);
      return jsonResponse(paginate(empty ? [] : clone(research), pagination));
    }),
  ),
];
