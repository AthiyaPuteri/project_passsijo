import { useCallback, useEffect, useRef, useState } from 'react';
import { describeRegisterFailure } from './registerModel.js';

/**
 * The life of ONE registration on the screen (Batch 18b). It owns what the screen must not: that only one request is on the wire, that the
 * request is cancelled when the screen goes away, and what a failure means. It does not know services (the route passes `onSubmit`), the
 * router, the auth store or any storage, and it keeps no password: the values travel through `submit` and are not stored here.
 *
 * `submit` resolves with `{ ok: true, user }`, `{ ok: false, ignored: true }` (a registration is already on the wire, or the wait after a 429 is not over) or
 * `{ ok: false, failure }` (see describeRegisterFailure). It NEVER sends a second request by itself: whatever the outcome, a new request is the user's
 * own act, and an answer of uncertain meaning (`failure.kind === 'uncertain'`) is not treated as a failure to retry.
 *
 * @param {{ onSubmit: (input: { username: string, email: string, password: string, signal: AbortSignal }) => Promise<{ user: object }> }} options
 */
export function useRegister({ onSubmit }) {
  const [state, setState] = useState({ status: 'idle', failure: null });
  const inFlight = useRef(false);
  const controller = useRef(null);
  const waitUntil = useRef(null); // end of the wait after a 429: read inside event handlers only, a render stays pure
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, []);

  const submit = useCallback(async ({ username, email, password }) => {
    if (inFlight.current) return { ok: false, ignored: true };
    if (waitUntil.current !== null && Date.now() < waitUntil.current) return { ok: false, ignored: true };
    inFlight.current = true;
    waitUntil.current = null;
    controller.current = new AbortController();
    const { signal } = controller.current;
    setState({ status: 'submitting', failure: null });
    try {
      const { user } = await onSubmit({ username, email, password, signal });
      if (mounted.current) setState({ status: 'created', failure: null });
      return { ok: true, user };
    } catch (error) {
      const failure = describeRegisterFailure(error, Date.now());
      if (failure.retryAt !== null) waitUntil.current = failure.retryAt;
      if (mounted.current && !signal.aborted) setState({ status: 'idle', failure: failure.kind === 'aborted' ? null : failure });
      return { ok: false, failure };
    } finally {
      inFlight.current = false;
    }
  }, [onSubmit]);

  const clearFailure = useCallback(() => {
    setState((current) => (current.failure === null ? current : { ...current, failure: null }));
  }, []);

  return { status: state.status, failure: state.failure, submitting: state.status === 'submitting', submit, clearFailure };
}
