import { http } from 'msw';
import { instrumentDetail, instruments } from '../data/index.js';
import { apiPath, clone, fieldIssue, jsonResponse, notFound, paginate, parseId, readPagination, validationError } from '../http.js';
import { latestDays } from '../data/marketDay.js';
import { withScenario } from '../scenarios.js';

/**
 * GET /api/v1/instruments[?q]    -> { data, page, pageSize, total }, each item with its `latestDay`; q: the code starts with it, or the name contains it
 * GET /api/v1/instruments/{id}   -> Instrument with priceStepRules and priceLimit
 */
export const instrumentHandlers = [
  http.get(
    apiPath('/instruments'),
    withScenario('instruments', ({ request, empty }) => {
      const params = new URL(request.url).searchParams;
      const pagination = readPagination(params);
      if (pagination.details) return validationError(pagination.details);
      const q = params.get('q');
      if (q !== null && !/^[\p{L}\p{N} .&()-]{1,50}$/u.test(q.trim())) return validationError([fieldIssue('query', 'q', 'INVALID_STRING', 'Use letters, digits, spaces or . & - ( ).')]);
      const text = (q ?? '').trim().toUpperCase();
      const found = instruments.filter((item) => item.symbol.startsWith(text) || item.name.toUpperCase().includes(text));
      return jsonResponse(paginate(empty ? [] : found.map((item) => ({ ...clone(item), latestDay: clone(latestDays[item.instrumentId]) })), pagination));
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
