import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from '../services/appError.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { resetWorkspaceStoreForTests, useWorkspaceStore } from '../stores/useWorkspaceStore.js';
import { readRequestContext, useRequestContext } from './requestContext.js';
import { useReadResource } from './useReadResource.js';

/** A load whose answer the test controls: resolve/reject by hand, and see the signal it was given. */
function controlled() {
  const calls = [];
  const load = vi.fn(({ signal }) => new Promise((resolve, reject) => calls.push({ signal, resolve, reject })));
  return { load, calls };
}

beforeEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
});

describe('loading, success and error', () => {
  it('starts loading, then shows the data', async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useReadResource(load));
    expect(result.current).toMatchObject({ data: null, isLoading: true, hasLoaded: false, error: null });
    await act(async () => calls[0].resolve({ n: 1 }));
    expect(result.current).toMatchObject({ data: { n: 1 }, isLoading: false, hasLoaded: true, error: null, isStale: false });
  });

  it('keeps the error (an AppError) and stops loading', async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useReadResource(load));
    const failure = new AppError('boom', { code: ERROR_CODES.UNKNOWN_ERROR });
    await act(async () => calls[0].reject(failure));
    expect(result.current).toMatchObject({ data: null, isLoading: false, error: failure, hasLoaded: false, isStale: false });
  });

  it('a synchronous throw inside load is an error, not a crash', async () => {
    const { result } = renderHook(() =>
      useReadResource(() => {
        throw new Error('sync');
      }),
    );
    await waitFor(() => expect(result.current.error?.message).toBe('sync'));
  });

  it('passes an AbortSignal that is not aborted while the read is current', () => {
    const { load, calls } = controlled();
    renderHook(() => useReadResource(load));
    expect(calls[0].signal.aborted).toBe(false);
  });

  it('does nothing when disabled, and reads when it becomes enabled', async () => {
    const { load, calls } = controlled();
    const { result, rerender } = renderHook(({ enabled }) => useReadResource(load, { enabled }), { initialProps: { enabled: false } });
    expect(load).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ isLoading: false, data: null });
    rerender({ enabled: true });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => calls[0].resolve('x'));
    expect(result.current.data).toBe('x');
  });
});

describe('refresh', () => {
  it('reads again, keeps the old data while loading, and replaces it', async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useReadResource(load));
    await act(async () => calls[0].resolve('first'));
    let pending;
    act(() => {
      pending = result.current.refresh();
    });
    expect(result.current).toMatchObject({ data: 'first', isLoading: true });
    await act(async () => {
      calls[1].resolve('second');
      await pending;
    });
    expect(result.current).toMatchObject({ data: 'second', isLoading: false });
  });

  it('a failed refresh keeps the old data and marks it stale', async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useReadResource(load));
    await act(async () => calls[0].resolve('kept'));
    act(() => {
      result.current.refresh();
    });
    await act(async () => calls[1].reject(new Error('later')));
    expect(result.current).toMatchObject({ data: 'kept', isStale: true, isLoading: false });
    expect(result.current.error.message).toBe('later');
  });

  it('a new refresh aborts the previous request, and the old answer is dropped', async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useReadResource(load));
    act(() => {
      result.current.refresh();
    });
    expect(calls[0].signal.aborted).toBe(true);
    await act(async () => {
      calls[0].resolve('old');
      calls[1].resolve('new');
    });
    expect(result.current.data).toBe('new');
  });

  it('there is no automatic retry after a failure', async () => {
    const { load, calls } = controlled();
    renderHook(() => useReadResource(load));
    await act(async () => calls[0].reject(new Error('x')));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe('abort and cleanup', () => {
  it('aborts the request on unmount and writes no state afterwards', async () => {
    const { load, calls } = controlled();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = renderHook(() => useReadResource(load));
    unmount();
    expect(calls[0].signal.aborted).toBe(true);
    await act(async () => calls[0].resolve('late'));
    expect(errors).not.toHaveBeenCalled();
  });

  it('an AbortError from the client is not shown as an error', async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useReadResource(load));
    act(() => {
      result.current.refresh();
    });
    await act(async () => calls[0].reject(new AppError('aborted', { code: ERROR_CODES.REQUEST_ABORTED })));
    expect(result.current.error).toBeNull();
  });

  it('refresh after unmount does nothing', async () => {
    const { load } = controlled();
    const { result, unmount } = renderHook(() => useReadResource(load));
    const { refresh } = result.current;
    unmount();
    await refresh();
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe('a key change', () => {
  it('aborts the old read, clears the old data, and reads again', async () => {
    const { load, calls } = controlled();
    const { result, rerender } = renderHook(({ id }) => useReadResource(load, { key: id }), { initialProps: { id: 'a' } });
    await act(async () => calls[0].resolve('data of a'));
    rerender({ id: 'b' });
    expect(calls[1]).toBeDefined();
    expect(result.current).toMatchObject({ data: null, isLoading: true });
    await act(async () => calls[1].resolve('data of b'));
    expect(result.current.data).toBe('data of b');
  });

  it('the data of the old key is never shown, not even for one render', async () => {
    const { load, calls } = controlled();
    const renders = [];
    const { rerender } = renderHook(
      ({ id }) => {
        const state = useReadResource(load, { key: id });
        renders.push({ id, data: state.data });
        return state;
      },
      { initialProps: { id: 'a' } },
    );
    await act(async () => calls[0].resolve('A-private'));
    rerender({ id: 'b' });
    expect(renders.filter((r) => r.id === 'b').every((r) => r.data === null)).toBe(true);
  });

  it('a slow answer of the old key does not overwrite the new key', async () => {
    const { load, calls } = controlled();
    const { result, rerender } = renderHook(({ id }) => useReadResource(load, { key: id }), { initialProps: { id: 'a' } });
    rerender({ id: 'b' });
    await act(async () => {
      calls[1].resolve('B');
      calls[0].resolve('A (late)');
    });
    expect(result.current.data).toBe('B');
  });

  it('a slow ERROR of the old key does not appear on the new key', async () => {
    const { load, calls } = controlled();
    const { result, rerender } = renderHook(({ id }) => useReadResource(load, { key: id }), { initialProps: { id: 'a' } });
    rerender({ id: 'b' });
    await act(async () => {
      calls[0].reject(new Error('old failure'));
      calls[1].resolve('B');
    });
    expect(result.current).toMatchObject({ data: 'B', error: null });
  });
});

describe('the live context check (no re-render needed)', () => {
  it('drops an answer when getContext no longer matches the context the read started in', async () => {
    let live = 'A';
    const { load, calls } = controlled();
    const { result } = renderHook(() => useReadResource(load, { context: 'A', getContext: () => live }));
    live = 'B'; // the store changed; React has not rendered it
    await act(async () => calls[0].resolve('data of A'));
    expect(result.current).toMatchObject({ data: null, isLoading: true, hasLoaded: false });
  });

  it('applies the answer when the context is unchanged', async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useReadResource(load, { context: 'A', getContext: () => 'A' }));
    await act(async () => calls[0].resolve('data of A'));
    expect(result.current.data).toBe('data of A');
  });
});

describe('generation: an answer from an old context (account A, then account B)', () => {
  const accountOf = (id) => ({ accountId: id, label: `Akun ${id}`, activeRun: { paperRunId: id * 10 } });
  const setup = () => {
    useWorkspaceStore.getState().setAccounts([accountOf(1), accountOf(2)]);
    useWorkspaceStore.getState().selectAccount(1);
    const calls = [];
    const load = vi.fn(({ signal }) => new Promise((resolve) => calls.push({ signal, resolve, account: useWorkspaceStore.getState().accountId })));
    const view = renderHook(() => useReadResource(load, { context: useRequestContext(), getContext: readRequestContext }));
    return { ...view, calls };
  };

  it("account A's slow answer never replaces account B's data", async () => {
    const { result, calls } = setup();
    expect(calls).toHaveLength(1);
    expect(calls[0].account).toBe(1);
    act(() => {
      useWorkspaceStore.getState().selectAccount(2);
    });
    expect(calls).toHaveLength(2);
    expect(calls[0].signal.aborted).toBe(true);
    await act(async () => {
      calls[1].resolve('B data');
      calls[0].resolve('A data (late)');
    });
    expect(result.current.data).toBe('B data');
  });

  it('even when B answers first and A answers last, B stays', async () => {
    const { result, calls } = setup();
    act(() => {
      useWorkspaceStore.getState().selectAccount(2);
    });
    await act(async () => calls[1].resolve('B data'));
    await act(async () => calls[0].resolve('A data (late)'));
    expect(result.current.data).toBe('B data');
  });

  it('the generation changes while the request runs: the answer is dropped even before React re-rendered', async () => {
    const { result, calls } = setup();
    // Change the store without act(): the hook has not rendered the new context yet when A answers.
    useWorkspaceStore.getState().selectAccount(2);
    calls[0].resolve('A data');
    await Promise.resolve();
    await Promise.resolve();
    expect(result.current.data).toBeNull();
    await act(async () => {});
  });

  it('a run change invalidates the read', async () => {
    const { result, calls } = setup();
    act(() => {
      useWorkspaceStore.getState().setRuns(1, [{ paperRunId: 10 }, { paperRunId: 11 }]);
      useWorkspaceStore.getState().selectRun(11);
    });
    await act(async () => calls[0].resolve('run 10 data'));
    expect(result.current.data).toBeNull();
  });

  it("a sign-out invalidates the read: the previous user's data can not reappear", async () => {
    useAuthStore.getState().setSession(sessionOf(CUSTOMER));
    const { result, calls } = setup();
    act(() => {
      useAuthStore.getState().clearSession();
    });
    await act(async () => calls[0].resolve('private data of user 1'));
    expect(result.current.data).toBeNull();
  });
});
