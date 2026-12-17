import { http } from 'msw';
import { instrumentDetail, instruments } from '../data/index.js';
import { apiPath, clone, fieldIssue, jsonResponse, notFound, paginate, parseId, readPagination, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';

/**
 * GET /api/v1/instruments        -> { data, page, pageSize, total }
 * GET /api/v1/instruments/{id}   -> Instrument with priceStepRules and priceLimit
 */
export const instrumentHandlers = [
  http.get(
    apiPath('/instruments'),
    withScenario('instruments', ({ request, empty }) => {
      const pagination = readPagination(new URL(request.url).searchParams);
      if (pagination.details) return validationError(pagination.details);
      return jsonResponse(paginate(empty ? [] : clone(instruments), pagination));
    }),
  ),

  http.get(
    apiPath('/instruments/:instrumentId'),
    withScenario('instruments', ({ params }) => {
      const instrumentId = parseId(params.instrumentId);
      if (instrumentId === null) {
        return validationError([fieldIssue('params', 'instrumentId', 'INVALID_ID', 'instrumentId must be a positive whole number.')]);
      }
      const detail = instrumentDetail(instrumentId);
      return detail ? jsonResponse(clone(detail)) : notFound('INSTRUMENT_NOT_FOUND', 'The instrument was not found.');
    }),
  ),
];
