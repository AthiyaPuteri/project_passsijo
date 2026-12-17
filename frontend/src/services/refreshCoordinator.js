import { normalizeError } from './errorNormalizer.js';

/**
 * Single-flight refresh (Batch 8c-2; FE guide §9.3).
 *
 * Why: the backend's refresh token is ONE-TIME (it rotates at every refresh, and a second use of an old one ends the whole
 * session: REFRESH_TOKEN_REUSED). So two refreshes that run side by side would destroy the session they want to save.
 * This coordinator makes every caller that needs a refresh in this JavaScript runtime wait for ONE shared refresh.
 *
 * How
 *   - One shared Promise per refresh. A call that arrives while a refresh of the SAME authentication generation is running
 *     gets that same Promise (and, on success, the same frozen result object). There is never a second request on the wire.
 *   - The Promise is forgotten as soon as it settles, success or failure, so the next call can start a new flight. A rejected
 *     Promise is never reused. The failure is the same AppError for every waiter and is passed on unchanged (no hiding
 *     REFRESH_TOKEN_REUSED etc. behind another code, no retry, no logout, no change of the authentication state).
 *   - The refresh is bound to the generation (and status) it started under. Its answer is written only if the caller-supplied
 *     `accept` still takes it for that generation; otherwise it is thrown away as stale and nothing changes in the new session.
 *   - No refresh is sent when nobody is signed in: the one-time cookie would be spent for an answer nobody can keep.
 *   - A call that arrives under ANOTHER generation does not join the old refresh and does not run beside it: it waits for the
 *     old one to settle (its result is ignored), checks again that its own generation is still current, and only then sends.
 *     So the browser never has two refresh requests in flight.
 *   - The caller's AbortSignal only ends that caller's WAIT (REQUEST_ABORTED). The shared refresh goes on for the others.
 *
 * Other tabs: the lock that keeps the refreshes of different tabs apart is injected as `runExclusive` (refreshLock.js, Batch 8c-3).
 * This module neither knows nor uses `navigator.locks`.
 *
 * Not here (later sub-batches): retrying or replaying the request that found the expired token (8c-4), timers or proactive refresh, the policy for what a failed refresh does to the session (8c-5), bootstrap.
 * This module imports no store and no HTTP client: the state and the real call are injected (see authRefreshSetup.js).
 * It never sees or keeps a refresh token (an HttpOnly cookie) and hands out no access token: the result only says "refreshed".
 *
 * @typedef {{ status: string, generation: number }} AuthPosition the part of the authentication state it needs
 * @typedef {Readonly<{ status: 'refreshed', generation: number }>} RefreshResult
 */

/** The stale-context failure: like a request aborted before it left, because nothing useful can be done for that context. */
function staleError(message) {
  return normalizeError(new DOMException(message, 'AbortError'), { method: 'POST', transport: true, sent: false });
}

function waitFor(promise, signal) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(normalizeError(new DOMException('The operation was aborted.', 'AbortError'), { method: 'POST', transport: true, sent: false }));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/**
 * @param {object} options
 * @param {(context: { generation: number }) => Promise<unknown>} options.refresh the real refresh call (authApi.refresh): resolves with the checked session answer
 * @param {() => AuthPosition} options.getAuth reads the authentication state NOW
 * @param {(answer: any, generation: number) => boolean} options.accept writes the answer for that generation; false = refused (stale)
 * @param {(error: unknown, context: { operation: string, generation: number }) => void} [options.onFailure] observes a failed shared flight once
 * @param {(task: () => Promise<any>) => Promise<any>} options.runExclusive runs the refresh while the cross-tab lock is held (refreshLock.js).
 */
export function createRefreshCoordinator({ refresh, getAuth, accept, runExclusive, onFailure } = {}) {
  if (typeof refresh !== 'function' || typeof getAuth !== 'function' || typeof accept !== 'function' || typeof runExclusive !== 'function') {
    throw new TypeError('createRefreshCoordinator needs refresh, getAuth, accept and runExclusive functions.');
  }

  if (onFailure !== undefined && typeof onFailure !== 'function') throw new TypeError('onFailure must be a function.');

  /** The newest refresh that is running or waiting its turn: { generation, promise }. null when none. */
  let current = null;

  function start(generation, previous) {
    const promise = (async () => {
      // Never two refresh requests at the same time: an older one (another generation) must settle first.
      if (previous !== null) await previous.promise.catch(() => {});
      const ensureContext = (when) => {
        const now = getAuth();
        if (now.generation !== generation || now.status !== 'authenticated') throw staleError(`The session changed ${when}.`);
      };
      ensureContext('before the refresh could start'); // nothing is queued for a context that is already gone

      // Cross-tab: one refresh at a time over all tabs. Waiting for the lock can take a while (another tab is refreshing), so
      // the context is checked AGAIN once the lock is ours, and the refresh is sent only if this session is still the one.
      return runExclusive(async () => {
        ensureContext('while the refresh waited for its turn');
        let answer;
        try {
          answer = await refresh({ generation });
        } catch (error) {
          throw normalizeError(error, { method: 'POST', transport: true }); // AppError passes through as the same object
        }
        ensureContext('before accepting the verified token');
        if (accept(answer, generation) !== true) throw staleError('The session changed while the refresh was running.');
        return Object.freeze({ status: 'refreshed', generation });
      }); // the lock is released here, after the answer was written (or refused), on success and on failure alike
    })().catch((error) => {
      onFailure?.(error, { operation: 'refresh', generation });
      throw error;
    });

    const flight = { generation, promise };
    // Forget it when it settles (a rejected promise is never reused), unless a newer one has taken the place. The extra
    // handler also keeps "nobody is waiting any more" (all callers aborted) from becoming an unhandled rejection.
    promise.then(
      () => {
        if (current === flight) current = null;
      },
      () => {
        if (current === flight) current = null;
      },
    );
    return flight;
  }

  /**
   * Make sure the access token is renewed. Every call that needs a refresh uses this; none calls authApi.refresh() itself.
   * @param {{ signal?: AbortSignal }} [options] `signal` only ends THIS caller's wait.
   * @returns {Promise<RefreshResult>} the same object for every caller of the same refresh
   * @throws {AppError} the refresh's own failure (unchanged), or REQUEST_ABORTED when the caller aborted or the context is stale
   */
  function refreshSession({ signal } = {}) {
    if (signal?.aborted) return Promise.reject(normalizeError(new DOMException('The operation was aborted.', 'AbortError'), { method: 'POST', transport: true, sent: false }));
    const position = getAuth();
    if (position.status !== 'authenticated') return Promise.reject(staleError('Nobody is signed in: there is nothing to refresh.'));

    const sameGeneration = current !== null && current.generation === position.generation;
    const flight = sameGeneration ? current : start(position.generation, current);
    if (!sameGeneration) current = flight;
    return waitFor(flight.promise, signal);
  }

  return Object.freeze({
    refreshSession,
    /** Whether a refresh is running or waiting right now (for tests and diagnostics; it holds nothing secret). */
    isRefreshing: () => current !== null,
  });
}
