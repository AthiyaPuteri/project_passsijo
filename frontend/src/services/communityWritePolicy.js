import { isValidId } from '../utils/identifiers.js';
import { POST_FILE_TYPES } from '../utils/postContract.js';
import { isProfileHandle } from '../utils/profileContract.js';
import { AppError, ERROR_CODES } from './appError.js';

/**
 * The boundary of the COMMUNITY writes (Batch 17b-PM, PM-02): the three methods the community write service needs, each wrapped so that only the verified community changes can be sent (OpenAPI Community, read only):
 *
 *   PUT          /me/profile
 *   PUT, DELETE  /profiles/{handle}/follow         /profiles/{handle}/block
 *   PUT, DELETE  /posts/{postId}/reaction
 *   POST         /posts          /posts/{postId}/replies          /posts/{postId}/reports
 *   PUT, DELETE  /posts/{postId}
 *   POST         /uploads                          the raw bytes of a post's picture or PDF (main, ADR 0007 era): the ONE call with a header, and that header is only a Content-Type of POST_FILE_TYPES
 *
 * Refused before anything is sent: any other method or path (no order, run, cancellation, funding, watchlist, notification or device path; no query string; no dot segment); a handle that is not a handle
 * (utils/profileContract.js `isProfileHandle`) or a post id that is not a positive whole number; a call without the authentication generation it started under; and any option other than
 * auth 'bearer', generation and signal (no headers: these routes have no Idempotency-Key). Nothing is sent twice by this wrapper, and a write is never replayed by the transport (ADR 0005).
 *
 * No React, no store, no network of its own.
 */
const invalid = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
const isPlain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isPostId = (text) => isValidId(Number(text)) && /^[1-9]\d{0,15}$/.test(text);

/** method + path pattern; `check` validates the captured part. */
export const COMMUNITY_WRITE_OPERATIONS = Object.freeze([
  Object.freeze({ methods: ['PUT'], pattern: /^\/me\/profile$/ }),
  Object.freeze({ methods: ['PUT', 'DELETE'], pattern: /^\/profiles\/([^/]+)\/(?:follow|block)$/, check: isProfileHandle }),
  Object.freeze({ methods: ['PUT', 'DELETE'], pattern: /^\/posts\/([^/]+)\/reaction$/, check: isPostId }),
  Object.freeze({ methods: ['POST'], pattern: /^\/posts$/ }),
  Object.freeze({ methods: ['POST'], pattern: /^\/posts\/([^/]+)\/(?:replies|reports)$/, check: isPostId }),
  Object.freeze({ methods: ['PUT', 'DELETE'], pattern: /^\/posts\/([^/]+)$/, check: isPostId }),
  Object.freeze({ methods: ['POST'], pattern: /^\/uploads$/ }),
]);

function allowed(method, path) {
  if (typeof path !== 'string') return false;
  return COMMUNITY_WRITE_OPERATIONS.some((operation) => {
    if (!operation.methods.includes(method)) return false;
    const match = operation.pattern.exec(path);
    return match !== null && (operation.check === undefined || operation.check(match[1]));
  });
}

/** The upload may name its Content-Type, and nothing else: one header, one of POST_FILE_TYPES. */
const isFileHeaders = (headers) => isPlain(headers) && Object.keys(headers).length === 1 && Object.keys(headers)[0] === 'Content-Type' && POST_FILE_TYPES.includes(headers['Content-Type']);

function checkOptions(options, path) {
  if (!isPlain(options)) throw invalid('A community write needs options that name its authentication generation.');
  const upload = path === '/uploads';
  if (Object.keys(options).some((name) => name !== 'auth' && name !== 'generation' && name !== 'signal' && !(upload && name === 'headers'))) throw invalid('A community write accepts only auth, generation and signal: no headers.');
  if (upload && !isFileHeaders(options.headers)) throw invalid('An upload names its file type, and only that.');
  if (options.auth !== 'bearer') throw invalid('A community write is sent as bearer.');
  if (!Number.isInteger(options.generation) || options.generation < 0) throw invalid('A community write needs the authentication generation it started under.');
}

/**
 * @param {{ put: Function, post: Function, delete: Function }} transport the app transport
 * @returns {Readonly<{ put: Function, post: Function, delete: Function }>}
 */
export function guardCommunityTransport(transport) {
  for (const name of ['put', 'post', 'delete']) if (typeof transport?.[name] !== 'function') throw new TypeError(`guardCommunityTransport needs ${name}.`);
  const refuse = (method, path) => invalid(`${method} ${typeof path === 'string' ? path.slice(0, 40) : ''} is not a community change.`);
  return Object.freeze({
    put: async (path, body, options) => {
      if (!allowed('PUT', path)) throw refuse('PUT', path);
      checkOptions(options);
      return transport.put(path, body, options);
    },
    post: async (path, body, options) => {
      if (!allowed('POST', path)) throw refuse('POST', path);
      checkOptions(options, path);
      return transport.post(path, body, options);
    },
    delete: async (path, options) => {
      if (!allowed('DELETE', path)) throw refuse('DELETE', path);
      checkOptions(options);
      return transport.delete(path, options);
    },
  });
}
