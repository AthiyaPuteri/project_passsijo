/**
 * What to do with a request that no handler matches.
 *
 * - A request to the API (/api/...) is an ERROR: it is logged and the request fails (the HTTP client reports a
 *   network error). It is never passed on, so a missing mock can not silently reach a real backend.
 * - Anything else (the page, scripts, styles, fonts, the dev server's own requests) is not our concern and is
 *   performed as it is, without noise.
 */

const API_PATH = /^\/api(\/|$)/;

/** @param {string} url absolute or relative URL */
export function isApiRequest(url) {
  try {
    return API_PATH.test(new URL(url, 'http://localhost').pathname);
  } catch {
    return false;
  }
}

/**
 * MSW 3 `onUnhandledFrame` callback (replaces `onUnhandledRequest` of MSW 2).
 * @param {{ frame: { protocol: string, data: { request?: Request } }, defaults: { warn: () => void, error: () => void } }} args
 */
export function onUnhandledFrame({ frame, defaults }) {
  if (frame.protocol !== 'http') return;
  const url = frame.data?.request?.url;
  if (typeof url !== 'string' || !isApiRequest(url)) return;
  defaults.error(); // only prints; the throw is what stops the request
  throw Response.error();
}
