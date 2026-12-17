import { useCallback, useRef, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeWriteError } from './profileModel.js';

/**
 * Sends the changes of a community screen, each at most once at a time (a second press while one is on its way does nothing), and keeps what is pending and what failed, by name (a reaction is `post:<id>`).
 * Nothing is shown as done before the server says so. A write is never sent again by itself (ADR 0005, D-1): when the sign-in had run out, `renew` reads something (a read renews it) and the customer is asked
 * to press once more.
 *
 * @param {() => Promise<void>} renew
 */
export function useWrites(renew) {
  const [state, setState] = useState({ pending: {}, messages: {} });
  const running = useRef(new Set());

  const run = useCallback(async (name, send) => {
    if (running.current.has(name)) return { ok: false, error: null };
    running.current.add(name);
    const settle = (pending, message) => setState((current) => ({ pending: { ...current.pending, [name]: pending }, messages: { ...current.messages, [name]: message } }));
    settle(true, undefined);
    try {
      const answer = await send(useAuthStore.getState().generation);
      settle(false, undefined);
      return { ok: true, answer };
    } catch (error) {
      if (error?.code === 'TOKEN_EXPIRED') await renew();
      settle(false, describeWriteError(error));
      return { ok: false, error };
    } finally {
      running.current.delete(name);
    }
  }, [renew]);

  const clearMessages = useCallback(() => setState((current) => ({ ...current, messages: {} })), []);
  return { pending: state.pending, messages: state.messages, run, clearMessages };
}
