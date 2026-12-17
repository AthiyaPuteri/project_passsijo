import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePolling } from './usePolling.js';

const setVisibility = (state) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  vi.useFakeTimers();
  setVisibility('visible');
});
afterEach(() => {
  expect(vi.getTimerCount(), 'no timer may be left behind').toBe(0);
  vi.useRealTimers();
  delete document.visibilityState;
});

describe('usePolling (real document)', () => {
  it('polls while mounted and stops on unmount, leaving no timer or listener', async () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const task = vi.fn().mockResolvedValue(1);
    const { unmount } = renderHook(() => usePolling(task, { intervalMs: 1000 }));
    await act(async () => vi.advanceTimersByTimeAsync(2500));
    expect(task).toHaveBeenCalledTimes(3);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    const added = add.mock.calls.filter((c) => c[0] === 'visibilitychange').map((c) => c[1]);
    const removed = remove.mock.calls.filter((c) => c[0] === 'visibilitychange').map((c) => c[1]);
    expect(added.length).toBeGreaterThan(0);
    expect(removed).toEqual(added);
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(task).toHaveBeenCalledTimes(3);
  });

  it('aborts the read in flight on unmount', async () => {
    let signal;
    const task = vi.fn((args) => {
      signal = args.signal;
      return new Promise(() => {});
    });
    const { unmount } = renderHook(() => usePolling(task, { intervalMs: 1000 }));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it('pauses while the tab is hidden and resumes when it is visible', async () => {
    const task = vi.fn().mockResolvedValue(1);
    const { unmount } = renderHook(() => usePolling(task, { intervalMs: 1000 }));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(task).toHaveBeenCalledTimes(1);
    act(() => setVisibility('hidden'));
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    expect(task).toHaveBeenCalledTimes(1);
    act(() => setVisibility('visible'));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(task).toHaveBeenCalledTimes(2);
    unmount();
  });

  it('does not poll when disabled; starts when enabled', async () => {
    const task = vi.fn().mockResolvedValue(1);
    const { rerender, unmount } = renderHook(({ enabled }) => usePolling(task, { intervalMs: 1000, enabled }), { initialProps: { enabled: false } });
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(task).not.toHaveBeenCalled();
    rerender({ enabled: true });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(task).toHaveBeenCalledTimes(1);
    rerender({ enabled: false });
    expect(vi.getTimerCount()).toBe(0);
    unmount();
  });

  it('uses the newest task and callback without restarting the loop', async () => {
    const first = vi.fn().mockResolvedValue('first');
    const second = vi.fn().mockResolvedValue('second');
    const results = [];
    const { rerender, unmount } = renderHook(({ task }) => usePolling(task, { intervalMs: 1000, onResult: (r) => results.push(r) }), { initialProps: { task: first } });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    rerender({ task: second });
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(results).toEqual(['first', 'second']);
    unmount();
  });

  it('a context change restarts the loop, aborts the old read and ignores its answer', async () => {
    const calls = [];
    const task = vi.fn(({ signal }) => new Promise((resolve) => calls.push({ signal, resolve })));
    const results = [];
    const { rerender, unmount } = renderHook(({ context }) => usePolling(task, { intervalMs: 1000, context, onResult: (r) => results.push(r) }), { initialProps: { context: 'A' } });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    rerender({ context: 'B' });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(calls).toHaveLength(2);
    expect(calls[0].signal.aborted).toBe(true);
    await act(async () => {
      calls[0].resolve('A late');
      calls[1].resolve('B');
    });
    expect(results).toEqual(['B']);
    unmount();
  });

  it('errors reach onError without an unhandled rejection', async () => {
    const seen = [];
    const handler = (reason) => seen.push(reason);
    globalThis.process.on('unhandledRejection', handler);
    const onError = vi.fn();
    const { unmount } = renderHook(() => usePolling(() => Promise.reject(new Error('nope')), { intervalMs: 1000, onError }));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(onError).toHaveBeenCalledTimes(1);
    unmount();
    globalThis.process.off('unhandledRejection', handler);
    expect(seen).toEqual([]);
  });
});
