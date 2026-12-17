import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from '../services/appError.js';
import { createPoller, MAX_SERVER_WAIT_MS } from './createPoller.js';

/** A fake document: its visibility and its listeners are under the test's control. */
function fakeDocument(state = 'visible') {
  const listeners = new Set();
  const doc = {
    visibilityState: state,
    addEventListener: vi.fn((type, fn) => type === 'visibilitychange' && listeners.add(fn)),
    removeEventListener: vi.fn((type, fn) => type === 'visibilitychange' && listeners.delete(fn)),
    set(value) {
      doc.visibilityState = value;
      listeners.forEach((fn) => fn());
    },
    get listenerCount() {
      return listeners.size;
    },
  };
  return doc;
}

/** A task that can be resolved by hand, so overlap can be observed. */
function manualTask() {
  const calls = [];
  const task = vi.fn(({ signal }) => new Promise((resolve, reject) => calls.push({ signal, resolve, reject })));
  return { task, calls };
}

const unhandled = [];
const onUnhandled = (reason) => unhandled.push(reason);

beforeEach(() => {
  vi.useFakeTimers();
  unhandled.length = 0;
  globalThis.process.on('unhandledRejection', onUnhandled);
});
afterEach(() => {
  globalThis.process.off('unhandledRejection', onUnhandled);
  expect(vi.getTimerCount(), 'no timer may be left behind').toBe(0);
  vi.useRealTimers();
});

const flush = async () => {
  await vi.advanceTimersByTimeAsync(0);
};

describe('interval', () => {
  it('reads at once, then again after each interval that follows the END of the previous read', async () => {
    const task = vi.fn().mockResolvedValue('ok');
    const poller = createPoller({ task, intervalMs: 1000, doc: fakeDocument() });
    poller.start();
    await flush();
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3000);
    expect(task).toHaveBeenCalledTimes(5);
    poller.stop();
  });

  it('delivers each result to onResult', async () => {
    const onResult = vi.fn();
    const task = vi.fn().mockResolvedValueOnce('a').mockResolvedValueOnce('b');
    const poller = createPoller({ task, intervalMs: 100, onResult, doc: fakeDocument() });
    poller.start();
    await vi.advanceTimersByTimeAsync(100);
    expect(onResult.mock.calls.map((c) => c[0])).toEqual(['a', 'b']);
    poller.stop();
  });

  it.each([[0], [9], [1.5], ['100'], [undefined]])('rejects the interval %j', (intervalMs) => {
    expect(() => createPoller({ task: vi.fn(), intervalMs })).toThrow(RangeError);
  });

  it('rejects a task that is not a function, and a ceiling below the interval', () => {
    expect(() => createPoller({ task: 'x', intervalMs: 100 })).toThrow(TypeError);
    expect(() => createPoller({ task: vi.fn(), intervalMs: 100, maxIntervalMs: 50 })).toThrow(RangeError);
  });
});

describe('no overlap', () => {
  it('never starts a read while the previous one is still running, however long it takes', async () => {
    const { task, calls } = manualTask();
    const poller = createPoller({ task, intervalMs: 100, doc: fakeDocument() });
    poller.start();
    await vi.advanceTimersByTimeAsync(10_000); // 100 intervals pass, the read is still running
    expect(task).toHaveBeenCalledTimes(1);
    calls[0].resolve('done');
    await flush();
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(task).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it('start() twice does not start two loops', async () => {
    const task = vi.fn().mockResolvedValue(1);
    const poller = createPoller({ task, intervalMs: 100, doc: fakeDocument() });
    poller.start();
    poller.start();
    await flush();
    expect(task).toHaveBeenCalledTimes(1);
    poller.stop();
  });

  it('at most one timer exists at any time', async () => {
    const task = vi.fn().mockResolvedValue(1);
    const poller = createPoller({ task, intervalMs: 100, doc: fakeDocument() });
    poller.start();
    for (let i = 0; i < 5; i += 1) {
      await vi.advanceTimersByTimeAsync(100);
      expect(vi.getTimerCount()).toBeLessThanOrEqual(1);
    }
    poller.stop();
  });
});

describe('visibility', () => {
  it('does not start while the tab is hidden', async () => {
    const task = vi.fn().mockResolvedValue(1);
    const poller = createPoller({ task, intervalMs: 100, doc: fakeDocument('hidden') });
    poller.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(task).not.toHaveBeenCalled();
    poller.stop();
  });

  it('hiding the tab clears the timer and aborts the read in flight', async () => {
    const doc = fakeDocument();
    const { task, calls } = manualTask();
    const poller = createPoller({ task, intervalMs: 100, doc });
    poller.start();
    await flush();
    doc.set('hidden');
    expect(calls[0].signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    calls[0].reject(new AppError('aborted', { code: ERROR_CODES.REQUEST_ABORTED }));
    await vi.advanceTimersByTimeAsync(5000);
    expect(task).toHaveBeenCalledTimes(1);
    poller.stop();
  });

  it('showing the tab again reads at once and then continues', async () => {
    const doc = fakeDocument();
    const task = vi.fn().mockResolvedValue(1);
    const poller = createPoller({ task, intervalMs: 1000, doc });
    poller.start();
    await flush();
    doc.set('hidden');
    await vi.advanceTimersByTimeAsync(5000);
    expect(task).toHaveBeenCalledTimes(1);
    doc.set('visible');
    await flush();
    expect(task).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(task).toHaveBeenCalledTimes(3);
    poller.stop();
  });

  it('a late answer from the read aborted by hiding is dropped', async () => {
    const doc = fakeDocument();
    const { task, calls } = manualTask();
    const onResult = vi.fn();
    const poller = createPoller({ task, intervalMs: 100, onResult, doc });
    poller.start();
    await flush();
    doc.set('hidden');
    calls[0].resolve('stale');
    await vi.advanceTimersByTimeAsync(500);
    expect(onResult).not.toHaveBeenCalled();
    poller.stop();
  });

  it('hide and show while a read is running never lets the old read count', async () => {
    const doc = fakeDocument();
    const { task, calls } = manualTask();
    const onResult = vi.fn();
    const poller = createPoller({ task, intervalMs: 100, onResult, doc });
    poller.start();
    await flush();
    doc.set('hidden');
    doc.set('visible');
    await flush();
    expect(calls).toHaveLength(2);
    expect(calls[0].signal.aborted).toBe(true);
    expect(calls[1].signal.aborted).toBe(false);
    calls[0].resolve('old');
    calls[1].resolve('new');
    await flush();
    expect(onResult.mock.calls.map((c) => c[0])).toEqual(['new']);
    poller.stop();
  });
});

describe('stopping', () => {
  it('stop() aborts the read in flight, clears the timer and removes the listener', async () => {
    const doc = fakeDocument();
    const { task, calls } = manualTask();
    const poller = createPoller({ task, intervalMs: 100, doc });
    poller.start();
    await flush();
    expect(doc.listenerCount).toBe(1);
    poller.stop();
    expect(calls[0].signal.aborted).toBe(true);
    expect(doc.listenerCount).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(poller.running).toBe(false);
  });

  it('stop() while waiting clears the pending timer', async () => {
    const poller = createPoller({ task: vi.fn().mockResolvedValue(1), intervalMs: 1000, doc: fakeDocument() });
    poller.start();
    await flush();
    expect(vi.getTimerCount()).toBe(1);
    poller.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a late answer after stop() is dropped and schedules nothing', async () => {
    const { task, calls } = manualTask();
    const onResult = vi.fn();
    const poller = createPoller({ task, intervalMs: 100, onResult, doc: fakeDocument() });
    poller.start();
    await flush();
    poller.stop();
    calls[0].resolve('late');
    await vi.advanceTimersByTimeAsync(1000);
    expect(onResult).not.toHaveBeenCalled();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('can be started again after stop()', async () => {
    const task = vi.fn().mockResolvedValue(1);
    const poller = createPoller({ task, intervalMs: 100, doc: fakeDocument() });
    poller.start();
    await flush();
    poller.stop();
    poller.start();
    await flush();
    expect(task).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it('stop() without start() and twice is harmless', () => {
    const poller = createPoller({ task: vi.fn(), intervalMs: 100, doc: fakeDocument() });
    expect(() => {
      poller.stop();
      poller.stop();
    }).not.toThrow();
  });
});

describe('errors', () => {
  it('a failing read is reported to onError and the loop continues, with no unhandled rejection', async () => {
    const onError = vi.fn();
    const onResult = vi.fn();
    const task = vi.fn().mockRejectedValueOnce(new Error('first')).mockResolvedValue('ok');
    const poller = createPoller({ task, intervalMs: 100, onError, onResult, doc: fakeDocument() });
    poller.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0].message).toBe('first');
    expect(onResult).toHaveBeenCalled();
    poller.stop();
    expect(unhandled).toEqual([]);
  });

  it('works without any callback: errors are swallowed, not thrown', async () => {
    const poller = createPoller({ task: vi.fn().mockRejectedValue(new Error('x')), intervalMs: 100, doc: fakeDocument() });
    poller.start();
    await vi.advanceTimersByTimeAsync(500);
    poller.stop();
    expect(unhandled).toEqual([]);
  });

  it('a throwing onError does not stop the loop or leak a rejection', async () => {
    const task = vi.fn().mockRejectedValue(new Error('x'));
    const poller = createPoller({
      task,
      intervalMs: 100,
      onError: () => {
        throw new Error('callback failed');
      },
      doc: fakeDocument(),
    });
    poller.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(task.mock.calls.length).toBeGreaterThan(1);
    poller.stop();
    expect(unhandled).toEqual([]);
  });

  it('a task that throws synchronously is handled like a rejection', async () => {
    const onError = vi.fn();
    const poller = createPoller({
      task: () => {
        throw new Error('sync');
      },
      intervalMs: 100,
      onError,
      doc: fakeDocument(),
    });
    poller.start();
    await flush();
    expect(onError).toHaveBeenCalledTimes(1);
    poller.stop();
  });

  it('an abort error is not reported as a failure', async () => {
    const onError = vi.fn();
    const task = vi.fn().mockRejectedValue(new AppError('aborted', { code: ERROR_CODES.REQUEST_ABORTED }));
    const poller = createPoller({ task, intervalMs: 100, onError, doc: fakeDocument() });
    poller.start();
    await flush();
    expect(onError).not.toHaveBeenCalled();
    poller.stop();
  });

  it('after failures the wait grows (x2, capped) and returns to normal after a success', async () => {
    const task = vi.fn().mockRejectedValue(new Error('down'));
    const poller = createPoller({ task, intervalMs: 100, maxIntervalMs: 400, doc: fakeDocument() });
    poller.start();
    await flush(); // call 1 fails -> wait 200
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(199);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1); // call 2 fails -> wait 400
    expect(task).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(400); // call 3 fails -> wait capped at 400
    expect(task).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(400);
    expect(task).toHaveBeenCalledTimes(4);
    task.mockResolvedValue('ok'); // call 5 succeeds -> wait 100 again
    await vi.advanceTimersByTimeAsync(400);
    expect(task).toHaveBeenCalledTimes(5);
    await vi.advanceTimersByTimeAsync(100);
    expect(task).toHaveBeenCalledTimes(6);
    poller.stop();
  });
});

describe('generation (context)', () => {
  it('an answer that arrives after the context changed is ignored', async () => {
    let context = 'account-A';
    const { task, calls } = manualTask();
    const onResult = vi.fn();
    const poller = createPoller({ task, intervalMs: 100, onResult, getContext: () => context, doc: fakeDocument() });
    poller.start();
    await flush();
    context = 'account-B';
    calls[0].resolve('data of A');
    await flush();
    expect(onResult).not.toHaveBeenCalled();
    poller.stop();
  });

  it('an error that arrives after the context changed is ignored too', async () => {
    let context = 'A';
    const { task, calls } = manualTask();
    const onError = vi.fn();
    const poller = createPoller({ task, intervalMs: 100, onError, getContext: () => context, doc: fakeDocument() });
    poller.start();
    await flush();
    context = 'B';
    calls[0].reject(new Error('A failed'));
    await flush();
    expect(onError).not.toHaveBeenCalled();
    poller.stop();
  });

  it('an answer of the unchanged context is applied', async () => {
    const onResult = vi.fn();
    const poller = createPoller({ task: vi.fn().mockResolvedValue('x'), intervalMs: 100, onResult, getContext: () => 'A', doc: fakeDocument() });
    poller.start();
    await flush();
    expect(onResult).toHaveBeenCalledWith('x');
    poller.stop();
  });
});

describe('immediate: false (Batch 11c: the screen has just read the same data)', () => {
  it('does NOT read at start: the first read comes one interval later, and then every interval', async () => {
    const task = vi.fn().mockResolvedValue('ok');
    const poller = createPoller({ task, intervalMs: 1000, immediate: false, doc: fakeDocument() });
    poller.start();
    await flush();
    expect(task).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(999);
    expect(task).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(task).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it('stops cleanly before the first read: no read, no timer, no listener', async () => {
    const task = vi.fn().mockResolvedValue('ok');
    const doc = fakeDocument();
    const poller = createPoller({ task, intervalMs: 1000, immediate: false, doc });
    poller.start();
    poller.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(task).not.toHaveBeenCalled();
    expect(doc.listenerCount).toBe(0);
  });

  it('a tab that starts hidden reads nothing; becoming visible reads at ONCE (returning to a screen always refreshes), then continues', async () => {
    const task = vi.fn().mockResolvedValue('ok');
    const doc = fakeDocument('hidden');
    const poller = createPoller({ task, intervalMs: 1000, immediate: false, doc });
    poller.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(task).not.toHaveBeenCalled();
    doc.set('visible');
    await flush();
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(task).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it('the default is unchanged: it reads at once', async () => {
    const task = vi.fn().mockResolvedValue('ok');
    const poller = createPoller({ task, intervalMs: 1000, doc: fakeDocument() });
    poller.start();
    await flush();
    expect(task).toHaveBeenCalledTimes(1);
    poller.stop();
  });
});

describe('Retry-After (Batch 11c follow-up: the server\'s wait is never shortened by the backoff)', () => {
  const waited = (seconds) => Object.assign(new Error('busy'), { retryAfterSeconds: seconds });

  it('a failure that says "wait 30 s" is not retried after the (shorter) backoff, but after 30 s; the backoff cap does not shorten it', async () => {
    const task = vi.fn().mockRejectedValueOnce(waited(30)).mockResolvedValue('ok');
    const poller = createPoller({ task, intervalMs: 100, maxIntervalMs: 400, doc: fakeDocument() });
    poller.start();
    await flush();
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(29_999); // plain backoff would have retried after 200 ms
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(100); // success: back to the normal wait
    expect(task).toHaveBeenCalledTimes(3);
    poller.stop();
  });

  it('a hint shorter than the backoff changes nothing, and a hint that is missing, zero, negative or not a number is ignored', async () => {
    for (const hint of [0.1, 0, -5, null, undefined, Number.NaN, '30', Infinity]) {
      const task = vi.fn().mockRejectedValue(hint === undefined ? new Error('down') : waited(hint));
      const poller = createPoller({ task, intervalMs: 100, maxIntervalMs: 400, doc: fakeDocument() });
      poller.start();
      await flush();
      await vi.advanceTimersByTimeAsync(199);
      expect(task, `hint ${String(hint)}`).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(task, `hint ${String(hint)}`).toHaveBeenCalledTimes(2);
      poller.stop();
    }
  });

  it('a very long hint is bounded (the screen does not go silent for hours)', async () => {
    const task = vi.fn().mockRejectedValueOnce(waited(24 * 3600)).mockResolvedValue('ok');
    const poller = createPoller({ task, intervalMs: 100, doc: fakeDocument() });
    poller.start();
    await flush();
    await vi.advanceTimersByTimeAsync(MAX_SERVER_WAIT_MS - 1);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it('the hint applies to ONE wait: after a success, or a later failure without a hint, it is gone; stop() leaves no timer', async () => {
    const task = vi.fn().mockRejectedValueOnce(waited(5)).mockRejectedValueOnce(new Error('down')).mockResolvedValue('ok');
    const poller = createPoller({ task, intervalMs: 100, maxIntervalMs: 400, doc: fakeDocument() });
    poller.start();
    await flush();
    await vi.advanceTimersByTimeAsync(5000); // call 2 fails without a hint -> backoff x4 = 400
    expect(task).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(399);
    expect(task).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(3);
    poller.stop();
  });

  it('a hidden tab still pauses everything, whatever was asked', async () => {
    const doc = fakeDocument();
    const task = vi.fn().mockRejectedValue(waited(60));
    const poller = createPoller({ task, intervalMs: 100, doc });
    poller.start();
    await flush();
    doc.set('hidden');
    await vi.advanceTimersByTimeAsync(120_000);
    expect(task).toHaveBeenCalledTimes(1);
    poller.stop();
  });
});

