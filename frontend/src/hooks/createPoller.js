import { isAbortError } from '../services/appError.js';

/**
 * A reusable polling loop without React (the hook usePolling wraps it).
 *
 * - One request at a time: the next wait starts only AFTER the previous request finished (no overlap, no pile-up).
 * - The wait is a single timer. Starting a tick never leaves another timer behind.
 * - A hidden tab pauses it: the pending timer is cleared and the request in flight is aborted. Becoming visible
 *   again reads at once (FE guide §10.3: "refresh on returning to an active screen") and then continues.
 * - Failures are handed to `onError` and never become unhandled rejections. After a failure the wait grows
 *   (x2 per consecutive failure, capped at `maxIntervalMs`) and returns to `intervalMs` after a success.
 * - When the failed answer carries a `Retry-After` (`error.retryAfterSeconds`, already parsed by the HTTP layer) the next wait is never shorter than that (the server's instruction wins over the
 *   backoff; the backoff cap does not shorten it; a hint is itself bounded by MAX_SERVER_WAIT_MS). It applies to the next wait only.
 * - `stop()` clears the timer, aborts the request, and removes the visibility listener. A late answer after
 *   `stop()` is dropped and schedules nothing.
 * - `getContext` (optional) is read when a request starts and again when its answer arrives; an answer from
 *   another context is dropped (FE guide §7.2).
 *
 * @template T
 * @param {object} options
 * @param {(args: { signal: AbortSignal }) => Promise<T>} options.task
 * @param {number} options.intervalMs  Wait between the END of one request and the start of the next. Whole ms, >= 10.
 * @param {number} [options.maxIntervalMs]  Upper bound of the wait after failures (default 8 x intervalMs).
 * @param {(result: T) => void} [options.onResult]
 * @param {(error: unknown) => void} [options.onError]
 * @param {() => string} [options.getContext]
 * @param {boolean} [options.immediate=true]  Read at once on start (default). With false the FIRST read comes one `intervalMs` after start: for a screen that has just read the same data
 *   itself, so the poller does not repeat that read at once (Batch 11c). Returning to a visible tab still reads at once either way.
 * @param {Document} [options.doc]  Injectable for tests (default: the global document, if any).
 * @returns {{ start: () => void, stop: () => void, readonly running: boolean }}
 */
/** A server hint ("Retry-After") longer than this is not followed to the letter: the screen must not go silent for hours. */
export const MAX_SERVER_WAIT_MS = 15 * 60 * 1000;

const serverWaitMs = (error) => {
  const seconds = error?.retryAfterSeconds;
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_SERVER_WAIT_MS) : 0;
};

export function createPoller({ task, intervalMs, maxIntervalMs, onResult, onError, getContext, immediate = true, doc = globalThis.document }) {
  if (typeof task !== 'function') throw new TypeError('task must be a function.');
  if (!Number.isInteger(intervalMs) || intervalMs < 10) throw new RangeError('intervalMs must be a whole number of at least 10.');
  const ceiling = maxIntervalMs ?? intervalMs * 8;
  if (!Number.isInteger(ceiling) || ceiling < intervalMs) throw new RangeError('maxIntervalMs must be a whole number of at least intervalMs.');

  let running = false;
  let timer = null;
  let controller = null; // the request in flight, if any
  let failures = 0;
  let serverWait = 0; // ms the last failure asked us to wait at least (Retry-After); 0 after a success
  let epoch = 0; // changes on every stop/pause, so an old tick can tell it is outdated

  const isHidden = () => doc?.visibilityState === 'hidden';
  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  function schedule() {
    clearTimer();
    if (!running || isHidden()) return;
    const wait = Math.max(Math.min(intervalMs * 2 ** Math.min(failures, 30), ceiling), serverWait);
    timer = setTimeout(tick, wait);
  }

  async function tick() {
    timer = null;
    if (!running || isHidden() || controller !== null) return; // never two requests at once
    const myEpoch = epoch;
    const myController = new AbortController();
    controller = myController;
    const startedIn = getContext?.();
    const isCurrent = () => running && myEpoch === epoch && !myController.signal.aborted && (getContext ? getContext() === startedIn : true);

    try {
      const result = await task({ signal: myController.signal });
      if (isCurrent()) {
        failures = 0;
        serverWait = 0;
        onResult?.(result);
      }
    } catch (error) {
      if (isCurrent() && !isAbortError(error)) {
        failures += 1;
        serverWait = serverWaitMs(error);
        try {
          onError?.(error);
        } catch {
          /* a failing callback must not break the loop */
        }
      }
    } finally {
      if (controller === myController) controller = null;
      if (myEpoch === epoch) schedule();
    }
  }

  function pause() {
    epoch += 1;
    clearTimer();
    controller?.abort();
    controller = null;
  }

  function onVisibilityChange() {
    if (!running) return;
    if (isHidden()) {
      pause();
    } else if (controller === null && timer === null) {
      tick(); // back on screen: read now, then continue
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      failures = 0;
      serverWait = 0;
      doc?.addEventListener('visibilitychange', onVisibilityChange);
      if (!isHidden()) {
        if (immediate) tick();
        else schedule();
      }
    },
    stop() {
      if (!running) return;
      running = false;
      doc?.removeEventListener('visibilitychange', onVisibilityChange);
      pause();
    },
    get running() {
      return running;
    },
  };
}
