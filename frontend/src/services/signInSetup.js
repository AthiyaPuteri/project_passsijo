import { useAuthStore } from '../stores/useAuthStore.js';
import { AppError, ERROR_CODES } from './appError.js';

/**
 * Where the sign-in flow (signInFlow.js) meets the authentication store (Batch 8e-3). Like authRefreshSetup.js it is wiring:
 * thin functions that read the state, or call ONE guarded store action each. No rules live here.
 * Only guarded actions are used (each refuses a context that is not the one that started the step); nothing here writes a session by hand.
 */

export function readSignInContext() {
  const { status, generation, challenge } = useAuthStore.getState();
  return { status, generation, challengeId: challenge?.challengeId ?? null };
}

/**
 * Resolves when the startup session check is over (status is no longer "checking"), so a sign-in never starts on a context
 * that the startup check is about to replace. Rejects when the caller aborts. No timer: it waits for the store.
 */
export function waitUntilChecked(signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AppError('The request was cancelled.', { code: ERROR_CODES.REQUEST_ABORTED }));
      return;
    }
    if (useAuthStore.getState().status !== 'checking') {
      resolve();
      return;
    }
    let stop = () => {};
    const onAbort = () => {
      stop();
      reject(new AppError('The request was cancelled.', { code: ERROR_CODES.REQUEST_ABORTED }));
    };
    stop = useAuthStore.subscribe((state) => {
      if (state.status === 'checking') return;
      stop();
      signal?.removeEventListener('abort', onAbort);
      resolve();
    });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export const commitSession = (session, generation) => useAuthStore.getState().acceptSignedInSession(session, generation);
export const commitChallenge = (challenge, generation) => useAuthStore.getState().acceptChallenge(challenge, generation);
export const recordAttemptsLeft = (attemptsLeft, generation) => useAuthStore.getState().updateAttemptsLeft(attemptsLeft, generation);
export const cancelChallenge = () => useAuthStore.getState().cancelVerification();
