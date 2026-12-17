import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { resetWorkspaceStoreForTests, useWorkspaceStore } from '../stores/useWorkspaceStore.js';
import { readRequestContext, requestContextOf, useRequestContext } from './requestContext.js';

beforeEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
});

describe('request context', () => {
  it('is auth generation : workspace generation : account : run', () => {
    expect(readRequestContext()).toBe('0:0:-:-');
    expect(requestContextOf({ generation: 3 }, { generation: 4, accountId: 1, runId: 2 })).toBe('3:4:1:2');
  });

  it('changes for every change that must invalidate a read', () => {
    const seen = new Set([readRequestContext()]);
    useWorkspaceStore.getState().setAccounts([{ accountId: 1, activeRun: { paperRunId: 2 } }, { accountId: 3 }]);
    useWorkspaceStore.getState().selectAccount(1);
    seen.add(readRequestContext());
    useWorkspaceStore.getState().selectAccount(3);
    seen.add(readRequestContext());
    useAuthStore.getState().setSession(sessionOf(CUSTOMER));
    seen.add(readRequestContext());
    useAuthStore.getState().clearSession();
    seen.add(readRequestContext());
    expect(seen.size).toBe(5);
  });

  it('the hook follows the stores', () => {
    const { result } = renderHook(() => useRequestContext());
    const before = result.current;
    act(() => useAuthStore.getState().clearSession());
    expect(result.current).not.toBe(before);
    expect(result.current).toBe(readRequestContext());
  });

  it('does not change when nothing relevant changed', () => {
    const before = readRequestContext();
    useWorkspaceStore.getState().setAccounts([{ accountId: 1 }]);
    expect(readRequestContext()).toBe(before);
  });
});
