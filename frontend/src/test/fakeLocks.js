/**
 * Tests only: a lock manager that behaves like `navigator.locks` (Web Locks API) for the parts the app uses, so that several
 * "tabs" of a test (independent module instances) can share ONE manager the way real tabs share the browser's.
 *
 *   request(name, callback)  or  request(name, { mode, signal, ifAvailable }, callback)
 *
 * - Exclusive: one holder per name; the others wait in the order they asked (first come, first served).
 * - The lock is released when the Promise returned by `callback` settles, resolved or rejected (a synchronous throw too).
 * - `request` resolves or rejects with whatever `callback` returned or threw.
 * - A `signal` that aborts while the request is still WAITING removes it from the queue and rejects with `signal.reason`;
 *   after the lock was granted the signal no longer matters. An already aborted signal rejects at once.
 * - `ifAvailable: true` calls `callback(null)` at once when the lock is held.
 * - Shared mode is not supported (the app never asks for it): asking for it throws.
 *
 * `events` is the history ({ type: 'requested' | 'granted' | 'released' | 'aborted', name, id }); `holder(name)` and
 * `waiting(name)` show the present state. The real browser's behaviour is not proven by this file: see docs (Batch 8c-3).
 */
export function createFakeLockManager() {
  const state = new Map(); // name -> { holder: id | null, queue: entry[] }
  const events = [];
  let nextId = 0;

  const slot = (name) => {
    if (!state.has(name)) state.set(name, { holder: null, queue: [] });
    return state.get(name);
  };

  function grantNext(name) {
    const entry = slot(name);
    if (entry.holder !== null || entry.queue.length === 0) return;
    const waiter = entry.queue.shift();
    waiter.cleanup();
    entry.holder = waiter.id;
    events.push({ type: 'granted', name, id: waiter.id });
    let result;
    try {
      result = Promise.resolve(waiter.callback({ name, mode: 'exclusive' }));
    } catch (error) {
      result = Promise.reject(error);
    }
    result.then(waiter.resolve, waiter.reject).finally(() => {
      entry.holder = null;
      events.push({ type: 'released', name, id: waiter.id });
      grantNext(name);
    });
  }

  function request(name, optionsOrCallback, maybeCallback) {
    const callback = typeof optionsOrCallback === 'function' ? optionsOrCallback : maybeCallback;
    const options = typeof optionsOrCallback === 'function' ? {} : optionsOrCallback ?? {};
    if (typeof name !== 'string' || name === '') return Promise.reject(new TypeError('The lock name must be a non-empty text.'));
    if (typeof callback !== 'function') return Promise.reject(new TypeError('The callback must be a function.'));
    if (options.mode !== undefined && options.mode !== 'exclusive') throw new Error('The fake lock manager supports exclusive locks only.');
    const { signal, ifAvailable } = options;

    return new Promise((resolve, reject) => {
      const id = (nextId += 1);
      events.push({ type: 'requested', name, id });
      if (signal?.aborted) {
        events.push({ type: 'aborted', name, id });
        reject(signal.reason);
        return;
      }
      const entry = slot(name);
      if (ifAvailable && (entry.holder !== null || entry.queue.length > 0)) {
        Promise.resolve(callback(null)).then(resolve, reject);
        return;
      }
      const waiter = { id, callback, resolve, reject, cleanup: () => signal?.removeEventListener('abort', onAbort) };
      function onAbort() {
        const index = entry.queue.indexOf(waiter);
        if (index === -1) return; // already granted: an abort no longer ends anything
        entry.queue.splice(index, 1);
        events.push({ type: 'aborted', name, id });
        reject(signal.reason);
      }
      signal?.addEventListener('abort', onAbort, { once: true });
      entry.queue.push(waiter);
      grantNext(name);
    });
  }

  return {
    request,
    events,
    holder: (name) => slot(name).holder,
    waiting: (name) => slot(name).queue.length,
  };
}

/** Put a lock manager on `navigator.locks` for the test; returns a function that puts the old state back. */
export function installLocks(manager) {
  const original = Object.getOwnPropertyDescriptor(globalThis.navigator, 'locks');
  Object.defineProperty(globalThis.navigator, 'locks', { value: manager, configurable: true, writable: true });
  return () => {
    if (original) Object.defineProperty(globalThis.navigator, 'locks', original);
    else delete globalThis.navigator.locks;
  };
}
