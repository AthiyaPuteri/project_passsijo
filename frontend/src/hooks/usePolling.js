import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPoller } from './createPoller.js';

/**
 * Poll `task` while the component is mounted and the tab is visible (see createPoller for the exact rules).
 *
 * The first request starts at once, so combine it with state in `onResult` (or use it next to useReadResource for
 * the first load). The poller restarts when `enabled`, `intervalMs`, `key` or `context` change; the newest `task`
 * and callbacks are always used without restarting.
 *
 * @param {(args: { signal: AbortSignal }) => Promise<unknown>} task
 * @param {object} options
 * @param {number} options.intervalMs
 * @param {boolean} [options.enabled=true]
 * @param {string} [options.key='']
 * @param {string} [options.context='']  from useRequestContext(): another context restarts the loop
 * @param {() => string} [options.getContext]  readRequestContext: an answer from another context is dropped
 * @param {(result: unknown) => void} [options.onResult]
 * @param {(error: unknown) => void} [options.onError]
 * @param {number} [options.maxIntervalMs]
 * @param {boolean} [options.immediate=true]  false: the first read comes one interval after the start (the caller has just read the same data); see createPoller
 */
export function usePolling(task, { intervalMs, enabled = true, key = '', context = '', getContext, onResult, onError, maxIntervalMs, immediate = true } = {}) {
  const latest = useRef({ task, onResult, onError, getContext });
  useLayoutEffect(() => {
    latest.current = { task, onResult, onError, getContext };
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const poller = createPoller({
      task: (args) => latest.current.task(args),
      intervalMs,
      maxIntervalMs,
      immediate,
      onResult: (result) => latest.current.onResult?.(result),
      onError: (error) => latest.current.onError?.(error),
      getContext: () => (latest.current.getContext ? latest.current.getContext() : context),
    });
    poller.start();
    return () => poller.stop();
  }, [enabled, intervalMs, maxIntervalMs, immediate, key, context]);
}
