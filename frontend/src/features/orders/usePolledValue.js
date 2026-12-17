import { useCallback, useState } from 'react';
import { usePolling } from '../../hooks/usePolling.js';
import { ORDER_POLLING } from './orderPolling.js';

const NONE = { owner: null, value: null, failed: false };

/**
 * The newest answer of a poll, for the screen that already read the same thing once (Batch 11c). It reuses the existing poller (hooks/usePolling.js: one read at a time, paused in a hidden
 * tab and read again on return, aborted on unmount, bounded backoff after failures, an answer of another context dropped) and adds only what is missing: somewhere to keep the answer, tied to
 * WHAT it is about.
 *
 * The answer belongs to an owner (`key` and `context`: which order or page, in which session, account and run). It is handed back only while the screen is still about that owner; when the
 * order, the filter, the page, the account, the run or the session changes it is simply not shown any more, so an answer can never appear in another context, not even for a render. A failed
 * poll keeps the last answer and says `failed` (the screen says the data may be out of date); the next good answer clears it. The first poll comes one interval after the start (`immediate:
 * false`), because the screen has just read the same data. Nothing is written, stored or cached.
 *
 * @template T
 * @param {object} options
 * @param {(args: { signal: AbortSignal }) => Promise<T>} options.task one read (GET only)
 * @param {boolean} options.enabled whether polling is worthwhile now (false: no timer at all)
 * @param {(value: T) => boolean} [options.done] true for an answer after which polling is no longer worthwhile (a finished order): the poller stops at once, with no timer left
 * @param {string} options.key what is read (order id, or status and page)
 * @param {string} options.context the request context of the render (useRequestContext)
 * @param {() => string} options.getContext the request context NOW (readRequestContext)
 * @returns {{ value: T | null, failed: boolean, active: boolean, clear: () => void }} `value` is the newest answer for THIS owner, or null; `active` says the poller is running
 */
export function usePolledValue({ task, enabled, done, key, context, getContext }) {
  const [state, setState] = useState(NONE);
  const owner = `${key}|${context}`;
  const mine = state.owner === owner;
  const active = enabled && !(mine && state.value !== null && done?.(state.value) === true);

  usePolling(task, {
    enabled: active,
    key,
    context,
    getContext,
    immediate: false,
    intervalMs: ORDER_POLLING.intervalMs,
    maxIntervalMs: ORDER_POLLING.maxIntervalMs,
    onResult: (value) => setState({ owner, value, failed: false }),
    onError: () => setState((previous) => ({ owner, value: previous.owner === owner ? previous.value : null, failed: true })),
  });

  const clear = useCallback(() => setState(NONE), []);
  return { value: mine ? state.value : null, failed: mine ? state.failed : false, active, clear };
}
