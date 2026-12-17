import { useCallback, useRef, useState } from 'react';
import { performExit } from '../../features/auth/authActions.js';
import { describeExit } from '../../features/auth/exitFeedback.js';

/**
 * The state of the "Keluar" button (customer account menu and staff sidebar). It asks the sign-out service and shows what the
 * RESULT says; it changes no store and navigates nowhere: when the local session ends, the route guard unmounts the private
 * layout and takes the user to /login, where the store's notice is shown. A second press while one is running does nothing
 * (and the service shares one flight per session anyway). No abort signal is passed: leaving the screen must not cancel an exit the user asked for.
 */
export function useExit() {
  const [state, setState] = useState({ pending: false, message: null });
  const running = useRef(false);

  const exit = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setState({ pending: true, message: null });
    let message = null;
    try {
      message = describeExit(await performExit()).message;
    } catch {
      message = describeExit(null).message; // the service does not reject; this is a safety net, never a success
    } finally {
      running.current = false;
      setState({ pending: false, message });
    }
  }, []);

  const clear = useCallback(() => setState((current) => (current.message === null ? current : { ...current, message: null })), []);

  return { pending: state.pending, message: state.message, exit, clear };
}
