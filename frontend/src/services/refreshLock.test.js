// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createFakeLockManager } from '../test/fakeLocks.js';
import { AppError } from './appError.js';
import { DEFAULT_LOCK_WAIT_MS, REFRESH_LOCK_NAME, REFRESH_LOCK_UNAVAILABLE, createRefreshLock } from './refreshLock.js';

const deferred = () => {
  const d = {};
  d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
  return d;
};
const settle = (promise) => promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// The fake manager must behave like the real Web Locks API, or the tests of the app prove nothing. This runs the same
// scenarios on the fake and, where the runtime has one (Node has navigator.locks), on the real implementation.
const implementations = [['the fake lock manager (tests)', () => createFakeLockManager()]];
if (typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function') {
  let counter = 0;
  implementations.push(['the real navigator.locks of this runtime (Node)', () => ({ request: (name, options, callback) => navigator.locks.request(`${name}:${(counter += 1)}`, options, callback), native: true })]);
}

describe.each(implementations)('lock semantics: %s', (_label, make) => {
  // each scenario gets its own lock name (the real manager is process-wide)
  const fresh = () => {
    const manager = make();
    const unique = `scenario-${Math.random().toString(36).slice(2)}`;
    return { request: (options, callback) => (manager.native ? navigator.locks.request(unique, options, callback) : manager.request(unique, options, callback)) };
  };

  it('is exclusive and first come, first served', async () => {
    const { request } = fresh();
    const log = [];
    const holders = Array.from({ length: 4 }, (_, n) =>
      request({ mode: 'exclusive' }, async () => {
        log.push(`start ${n}`);
        await tick();
        log.push(`end ${n}`);
      }),
    );
    await Promise.all(holders);
    expect(log).toEqual(['start 0', 'end 0', 'start 1', 'end 1', 'start 2', 'end 2', 'start 3', 'end 3']);
  });

  it('is released when the callback rejects, and the request rejects with that error', async () => {
    const { request } = fresh();
    const boom = new Error('boom');
    const first = settle(request({ mode: 'exclusive' }, async () => { throw boom; }));
    const second = request({ mode: 'exclusive' }, async () => 'second ran');
    expect((await first).error).toBe(boom);
    expect(await second).toBe('second ran');
  });

  it('returns what the callback returned', async () => {
    const { request } = fresh();
    expect(await request({ mode: 'exclusive' }, async () => 42)).toBe(42);
  });

  it('a request that is still WAITING can be aborted with the reason of the signal, and then never runs', async () => {
    const { request } = fresh();
    const hold = deferred();
    const holder = request({ mode: 'exclusive' }, () => hold.promise);
    const controller = new AbortController();
    let ran = false;
    const waiting = settle(request({ mode: 'exclusive', signal: controller.signal }, async () => { ran = true; }));
    await tick();
    const reason = new DOMException('too long', 'TimeoutError');
    controller.abort(reason);
    expect((await waiting).error).toBe(reason);
    hold.resolve();
    await holder;
    await tick();
    expect(ran).toBe(false);
  });

  it('a signal that aborts AFTER the lock was granted does not stop the holder', async () => {
    const { request } = fresh();
    const controller = new AbortController();
    const hold = deferred();
    const holding = request({ mode: 'exclusive', signal: controller.signal }, () => hold.promise.then(() => 'finished'));
    await tick();
    controller.abort();
    hold.resolve();
    expect(await holding).toBe('finished');
  });
});

describe('createRefreshLock with a lock manager', () => {
  it('uses one constant lock name with no user, session or token in it', async () => {
    expect(REFRESH_LOCK_NAME).toBe('bions:auth:refresh');
    const manager = createFakeLockManager();
    await createRefreshLock({ locks: manager }).runExclusive(async () => {});
    expect(new Set(manager.events.map((event) => event.name))).toEqual(new Set([REFRESH_LOCK_NAME]));
  });

  it('runs the task while it holds the lock, and releases the lock after success', async () => {
    const manager = createFakeLockManager();
    const lock = createRefreshLock({ locks: manager });
    let heldInside = null;
    const result = await lock.runExclusive(async () => {
      heldInside = manager.holder(REFRESH_LOCK_NAME);
      return 'done';
    });
    expect(result).toBe('done');
    expect(heldInside).not.toBeNull();
    await tick();
    expect(manager.holder(REFRESH_LOCK_NAME)).toBeNull();
    expect(manager.events.map((event) => event.type)).toEqual(['requested', 'granted', 'released']);
  });

  it('releases the lock after a failure, and passes the very same error on', async () => {
    const manager = createFakeLockManager();
    const lock = createRefreshLock({ locks: manager });
    const failure = new AppError('x', { code: 'REFRESH_TOKEN_REUSED', status: 401 });
    const outcome = await settle(lock.runExclusive(async () => { throw failure; }));
    expect(outcome.error).toBe(failure);
    await tick();
    expect(manager.holder(REFRESH_LOCK_NAME)).toBeNull();
    expect(await lock.runExclusive(async () => 'next')).toBe('next'); // no deadlock
  });

  it('a task that throws synchronously also releases the lock', async () => {
    const manager = createFakeLockManager();
    const lock = createRefreshLock({ locks: manager });
    const boom = new Error('sync');
    expect((await settle(lock.runExclusive(() => { throw boom; }))).error).toBe(boom);
    await tick();
    expect(manager.holder(REFRESH_LOCK_NAME)).toBeNull();
  });

  it('two callers run one after the other, never together', async () => {
    const manager = createFakeLockManager();
    const lock = createRefreshLock({ locks: manager });
    const first = deferred();
    const log = [];
    const a = lock.runExclusive(async () => { log.push('a start'); await first.promise; log.push('a end'); });
    const b = lock.runExclusive(async () => { log.push('b start'); log.push('b end'); });
    await tick();
    expect(log).toEqual(['a start']);
    expect(manager.waiting(REFRESH_LOCK_NAME)).toBe(1);
    first.resolve();
    await Promise.all([a, b]);
    expect(log).toEqual(['a start', 'a end', 'b start', 'b end']);
  });

  it('waiting is limited: past the limit it fails with REQUEST_TIMEOUT, the task never runs and nothing stays queued', async () => {
    const manager = createFakeLockManager();
    const hold = deferred();
    void manager.request(REFRESH_LOCK_NAME, () => hold.promise); // another tab holds the lock and does not let go
    const lock = createRefreshLock({ locks: manager, waitLimitMs: 30 });
    let ran = false;
    const outcome = await settle(lock.runExclusive(async () => { ran = true; }));
    expect(outcome.error).toBeInstanceOf(AppError);
    expect(outcome.error.code).toBe('REQUEST_TIMEOUT');
    expect(outcome.error.outcomeUncertain).toBe(false);
    expect(ran).toBe(false);
    expect(manager.waiting(REFRESH_LOCK_NAME)).toBe(0);
    hold.resolve();
    await tick();
    expect(ran).toBe(false); // the timed-out request does not run later
  });

  it('the wait limit ends with the wait: a lock that is granted is not cut short', async () => {
    const manager = createFakeLockManager();
    const lock = createRefreshLock({ locks: manager, waitLimitMs: 20 });
    const result = await lock.runExclusive(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60)); // longer than the limit
      return 'finished';
    });
    expect(result).toBe('finished');
  });

  it('the default limit is longer than the 30 s of the HTTP client', () => {
    expect(DEFAULT_LOCK_WAIT_MS).toBeGreaterThan(30_000);
    expect(() => createRefreshLock({ waitLimitMs: 0 })).toThrow(RangeError);
    expect(() => createRefreshLock({ waitLimitMs: Number.NaN })).toThrow(RangeError);
  });

  it('works with the real navigator.locks of the runtime when none is given', async () => {
    if (typeof navigator === 'undefined' || typeof navigator.locks?.request !== 'function') return; // nothing to try in this runtime
    const lock = createRefreshLock();
    expect(lock.isCrossTabProtected()).toBe(true);
    const log = [];
    const a = lock.runExclusive(async () => { log.push('a start'); await tick(); log.push('a end'); });
    const b = lock.runExclusive(async () => { log.push('b start'); });
    await Promise.all([a, b]);
    expect(log).toEqual(['a start', 'a end', 'b start']);
  });
});

describe('without Web Locks: the refresh is NOT run', () => {
  it.each([
    ['no lock manager', null],
    ['an object without request()', {}],
    ['request is not a function', { request: 'no' }],
  ])('%s: REFRESH_LOCK_UNAVAILABLE and the task never starts', async (_label, locks) => {
    const lock = createRefreshLock({ locks });
    let ran = false;
    const outcome = await settle(lock.runExclusive(async () => { ran = true; }));
    expect(outcome.error).toBeInstanceOf(AppError);
    expect(outcome.error.code).toBe(REFRESH_LOCK_UNAVAILABLE);
    expect(ran).toBe(false);
    expect(lock.isCrossTabProtected()).toBe(false);
  });

  it('a browser that refuses to give a lock (SecurityError): unavailable, the task never starts, no second try without a lock', async () => {
    let asked = 0;
    const refusing = { request: async () => { asked += 1; throw new DOMException('not allowed', 'SecurityError'); } };
    const lock = createRefreshLock({ locks: refusing });
    let ran = false;
    const outcome = await settle(lock.runExclusive(async () => { ran = true; }));
    expect(outcome.error.code).toBe(REFRESH_LOCK_UNAVAILABLE);
    expect(outcome.error.cause.name).toBe('SecurityError');
    expect(ran).toBe(false);
    expect(asked).toBe(1);
  });

  it('request() that throws at once (not a rejected promise) is also "unavailable"', async () => {
    const lock = createRefreshLock({ locks: { request: () => { throw new TypeError('bad'); } } });
    expect((await settle(lock.runExclusive(async () => {}))).error.code).toBe(REFRESH_LOCK_UNAVAILABLE);
  });

  it('a task that already ran and then failed is never run a second time', async () => {
    let runs = 0;
    const manager = createFakeLockManager();
    const lock = createRefreshLock({ locks: manager });
    const failure = new Error('after start');
    await settle(lock.runExclusive(async () => { runs += 1; throw failure; }));
    expect(runs).toBe(1);
  });

  it('the message is for developers; the code is what the screens use', async () => {
    const outcome = await settle(createRefreshLock({ locks: null }).runExclusive(async () => {}));
    expect(outcome.error.message).not.toMatch(/token|cookie/i);
  });
});


describe('shared auth operation cancellation', () => {
  it('preserves caller cancellation while queued and never runs the cancelled task', async () => {
    const locks = createFakeLockManager();
    const lock = createRefreshLock({ locks });
    const hold = deferred();
    const first = lock.runExclusive(() => hold.promise);
    const controller = new AbortController();
    let ran = false;
    const waiting = settle(lock.runExclusive(() => { ran = true; }, { operation: 'login', signal: controller.signal }));
    expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(1);
    controller.abort('custom reason');
    const result = await waiting;
    expect(result.error).toMatchObject({ code: 'REQUEST_ABORTED', outcomeUncertain: false });
    hold.resolve();
    await first;
    expect(ran).toBe(false);
    expect(locks.waiting(REFRESH_LOCK_NAME)).toBe(0);
  });

  it('refuses a late grant even if the adapter invokes the callback after cancellation', async () => {
    const controller = new AbortController();
    const locks = { request: (_name, _options, callback) => { controller.abort(); return callback({}); } };
    const lock = createRefreshLock({ locks });
    let ran = false;
    await expect(lock.runExclusive(() => { ran = true; }, { operation: 'verify', signal: controller.signal }))
      .rejects.toMatchObject({ code: 'REQUEST_ABORTED', outcomeUncertain: false });
    expect(ran).toBe(false);
  });

  it('refuses a callback when the adapter supplies no lock', async () => {
    const locks = { request: (_name, _options, callback) => callback(null) };
    const lock = createRefreshLock({ locks });
    let ran = false;
    await expect(lock.runExclusive(() => { ran = true; }, { operation: 'logout' }))
      .rejects.toMatchObject({ code: 'AUTH_LOCK_UNAVAILABLE' });
    expect(ran).toBe(false);
  });

  it('keeps pre-grant timeout distinct from adapter refusal when a caller signal is supplied', async () => {
    const locks = createFakeLockManager();
    const lock = createRefreshLock({ locks, waitLimitMs: 20 });
    const hold = deferred();
    const first = lock.runExclusive(() => hold.promise);
    const controller = new AbortController();
    let ran = false;
    try {
      await expect(lock.runExclusive(() => { ran = true; }, { operation: 'verify', signal: controller.signal }))
        .rejects.toMatchObject({ code: 'REQUEST_TIMEOUT', outcomeUncertain: false });
      expect(ran).toBe(false);
      expect(controller.signal.aborted).toBe(false);
    } finally {
      hold.resolve();
      await first;
    }
  });
});
