import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isAbortError } from '../services/appError.js';

/**
 * A generic read: run an async `load`, keep its loading / data / error state, and make sure an answer from an
 * OLD context can never replace the data of the CURRENT one (FE guide §10.2).
 *
 * @template T
 * @param {(args: { signal: AbortSignal }) => Promise<T>} load  Pass `signal` on to the HTTP client.
 *   `load` itself may change between renders; the newest one is used.
 * @param {object} [options]
 * @param {boolean} [options.enabled=true]  false: nothing is requested and the state is reset.
 * @param {string} [options.key='']         Identity of WHAT is read (for example the id in the path).
 *   When it changes the previous read is aborted and the data is cleared.
 * @param {string} [options.context='']     Identity of WHERE it is read (see hooks/requestContext.js:
 *   useRequestContext()). When it changes, the read restarts and the private data of the old context is cleared.
 * @param {() => string} [options.getContext]  Reads the context NOW. It is compared when an answer arrives,
 *   because the stores can change before React has rendered the new context. Defaults to the context of the
 *   latest render.
 * @returns {{ data: T | null, error: unknown, isLoading: boolean, hasLoaded: boolean, isStale: boolean, refresh: () => Promise<void> }}
 *   `isStale` is true when a refresh failed and the data shown is the older, still valid, data of the same context.
 *
 * Rules:
 * - The request is aborted on unmount, on a change of `key`/`context`/`enabled`, and when `refresh()` starts a new one.
 * - Nothing is written to state after the read was replaced or the component unmounted.
 * - An abort is not an error. Any other failure is kept as `error` (an AppError when the HTTP client threw it).
 * - There is no automatic retry. `refresh()` is the only way to ask again.
 */
export function useReadResource(load, { enabled = true, key = '', context = '', getContext } = {}) {
  // `owner` says which read (key + context) a state belongs to. A state that belongs to another owner is never
  // shown, not even for one render, so the private data of an old context can not flash on the new one.
  const owner = `${key}|${context}`;
  const [state, setState] = useState({ owner: null, data: null, error: null, isLoading: true, hasLoaded: false });

  const latest = useRef({ load, owner, context, getContext });
  // Layout effects run before the effect that starts the read, so it always sees the latest values.
  useLayoutEffect(() => {
    latest.current = { load, owner, context, getContext };
  });

  const current = useRef({ controller: null, id: 0, mounted: false });

  const start = useCallback((showLoading) => {
    const slot = current.current;
    slot.controller?.abort();
    const controller = new AbortController();
    const id = slot.id + 1;
    slot.id = id;
    slot.controller = controller;
    const readContext = () => (latest.current.getContext ? latest.current.getContext() : latest.current.context);
    const startedIn = readContext();
    const startedOwner = latest.current.owner;

    if (showLoading) {
      setState((previous) => (previous.owner === startedOwner ? { ...previous, isLoading: true } : { owner: startedOwner, data: null, error: null, isLoading: true, hasLoaded: false }));
    }

    // "Still mine": not replaced, not aborted, still mounted, and the context did not change in the meantime.
    const isCurrent = () => slot.mounted && slot.id === id && !controller.signal.aborted && readContext() === startedIn;

    // `load` runs now (not in a microtask); a synchronous throw inside it becomes a rejection.
    return new Promise((resolve) => resolve(latest.current.load({ signal: controller.signal }))).then(
        (data) => {
          if (isCurrent()) setState({ owner: startedOwner, data, error: null, isLoading: false, hasLoaded: true });
        },
        (error) => {
          if (!isCurrent() || isAbortError(error)) return;
          setState((previous) => ({ ...(previous.owner === startedOwner ? previous : { data: null, hasLoaded: false }), owner: startedOwner, error, isLoading: false }));
        },
      );
  }, []);

  useEffect(() => {
    const slot = current.current;
    slot.mounted = true;
    if (!enabled) return undefined;
    start(false); // the state is already "loading" for this owner, so nothing is set here
    return () => {
      slot.mounted = false;
      slot.id += 1;
      slot.controller?.abort();
      slot.controller = null;
      setState({ owner: null, data: null, error: null, isLoading: true, hasLoaded: false }); // forget: a new read starts clean
    };
  }, [enabled, key, context, start]);

  const refresh = useCallback(() => (current.current.mounted ? start(true) : Promise.resolve()), [start]);

  if (!enabled) return { data: null, error: null, isLoading: false, hasLoaded: false, isStale: false, refresh };
  const view = state.owner === owner ? state : { data: null, error: null, isLoading: true, hasLoaded: false };
  return { data: view.data, error: view.error, isLoading: view.isLoading, hasLoaded: view.hasLoaded, isStale: view.error !== null && view.hasLoaded, refresh };
}
