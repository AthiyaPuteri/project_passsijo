import { AppError } from './appError.js';
import { normalizeError } from './errorNormalizer.js';

/** Shared exclusive Web Lock for WEB operations that use the browser's auth credentials. */
export const REFRESH_LOCK_NAME = 'bions:auth:refresh';
export const REFRESH_LOCK_UNAVAILABLE = 'REFRESH_LOCK_UNAVAILABLE';
export const AUTH_LOCK_UNAVAILABLE = 'AUTH_LOCK_UNAVAILABLE';
export const DEFAULT_LOCK_WAIT_MS = 45_000;

function unavailable(operation, cause) {
  const code = operation === 'refresh' ? REFRESH_LOCK_UNAVAILABLE : AUTH_LOCK_UNAVAILABLE;
  return new AppError('Koordinasi autentikasi antar-tab tidak tersedia.', { code, cause });
}

function waitFailure(reason) {
  const error = reason?.name === 'TimeoutError' ? reason : new DOMException('The lock wait was aborted.', 'AbortError');
  return normalizeError(error, { method: 'POST', transport: true, sent: false });
}

/**
 * Browser-owned lock lifetime. The caller supplies core work and must never acquire this lock from inside it.
 * The adapter is looked up at each acquisition when omitted.
 */
export function createRefreshLock({ locks, waitLimitMs = DEFAULT_LOCK_WAIT_MS } = {}) {
  if (!Number.isFinite(waitLimitMs) || waitLimitMs <= 0) throw new RangeError('waitLimitMs must be a positive number.');

  const manager = () => {
    const candidate = locks === undefined ? (typeof navigator === 'undefined' ? undefined : navigator.locks) : locks;
    return candidate && typeof candidate.request === 'function' ? candidate : null;
  };

  /**
   * @template T
   * @param {() => Promise<T> | T} task full critical section, including HTTP completion
   * @param {{ operation?: 'refresh' | 'login' | 'verify' | 'logout' | 'bootstrap', signal?: AbortSignal }} [options]
   * @returns {Promise<T>}
   */
  async function runExclusive(task, { operation = 'refresh', signal } = {}) {
    if (signal !== undefined && (typeof signal?.aborted !== 'boolean' ||
      typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function')) {
      throw new AppError('signal must be an AbortSignal.', { code: 'INVALID_REQUEST' });
    }
    if (signal?.aborted) throw waitFailure(signal.reason);
    // The wait deadline applies to acquisition, while the core request uses its own signal and timeout.
    const deadline = typeof AbortSignal === 'undefined' ? undefined : AbortSignal.timeout?.(waitLimitMs);
    const combined = signal && deadline ? new AbortController() : null;
    const waitSignal = combined?.signal ?? signal ?? deadline;
    const cancelByCaller = () => combined.abort(signal.reason);
    const cancelByDeadline = () => combined.abort(deadline.reason);
    if (combined) {
      signal.addEventListener('abort', cancelByCaller, { once: true });
      deadline.addEventListener('abort', cancelByDeadline, { once: true });
    }

    let started = false;
    try {
      const available = manager();
      if (available === null) throw unavailable(operation);
      const options = waitSignal ? { mode: 'exclusive', signal: waitSignal } : { mode: 'exclusive' };
      return await available.request(REFRESH_LOCK_NAME, options, (lock) => {
        // Recheck at grant so a cancelled waiter cannot run, even if the adapter races with abort.
        if (waitSignal?.aborted) throw waitFailure(waitSignal.reason);
        if (!lock) throw unavailable(operation);
        started = true;
        return task();
      });
    } catch (error) {
      if (started || error instanceof AppError) throw error;
      if (waitSignal?.aborted) throw waitFailure(waitSignal.reason);
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw waitFailure(error);
      throw unavailable(operation, error);
    } finally {
      if (combined) {
        signal.removeEventListener('abort', cancelByCaller);
        deadline.removeEventListener('abort', cancelByDeadline);
      }
    }
  }

  return Object.freeze({ runExclusive, isCrossTabProtected: () => manager() !== null });
}
