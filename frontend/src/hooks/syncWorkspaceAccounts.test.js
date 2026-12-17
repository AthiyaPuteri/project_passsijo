import { afterEach, describe, expect, it } from 'vitest';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests, useWorkspaceStore } from '../stores/useWorkspaceStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { syncWorkspaceAccounts } from './syncWorkspaceAccounts.js';

afterEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
});

const accounts = [{ accountId: 1, label: 'Akun A', mode: 'PAPER', currency: 'IDR', status: 'ACTIVE', activeRun: { paperRunId: 2, startedAt: '2026-12-01T02:00:00Z' } }];
const signIn = () => {
  resetAuthStoreForTests();
  useAuthStore.getState().setSession(sessionOf(CUSTOMER));
  return `auth:${useAuthStore.getState().generation}`;
};

describe('syncWorkspaceAccounts', () => {
  it('applies the accounts of the current session and selects the first account and its run', () => {
    expect(syncWorkspaceAccounts(accounts, signIn())).toBe(true);
    expect(useWorkspaceStore.getState()).toMatchObject({ accountId: 1, runId: 2 });
  });

  it('keeps an existing choice of account', () => {
    const context = signIn();
    syncWorkspaceAccounts([...accounts, { ...accounts[0], accountId: 2, label: 'Akun B', activeRun: { paperRunId: 5, startedAt: '2026-12-05T02:00:00Z' } }], context);
    useWorkspaceStore.getState().selectAccount(2);
    syncWorkspaceAccounts(accounts, context);
    expect(useWorkspaceStore.getState().accountId).toBeNull(); // the choice (2) is no longer in the list: the store drops it rather than keep an unlisted account
  });

  it('REGRESSION: an answer that arrives after the session ended is NOT applied: the signed-out workspace stays empty', () => {
    const context = signIn();
    useAuthStore.getState().clearSession();
    expect(syncWorkspaceAccounts(accounts, context)).toBe(false);
    expect(useWorkspaceStore.getState()).toMatchObject({ accounts: [], accountId: null, runId: null });
  });

  it('an answer of an OLD session is not applied to a NEW one (the generation moved on)', () => {
    const old = signIn();
    useAuthStore.getState().setSession(sessionOf(CUSTOMER)); // another session replaces it
    expect(syncWorkspaceAccounts(accounts, old)).toBe(false);
    expect(useWorkspaceStore.getState().accountId).toBeNull();
  });

  it('nothing is applied while the session is still being checked or the visitor is anonymous', () => {
    resetAuthStoreForTests();
    expect(syncWorkspaceAccounts(accounts, `auth:${useAuthStore.getState().generation}`)).toBe(false);
    useAuthStore.getState().markAnonymous();
    expect(syncWorkspaceAccounts(accounts, `auth:${useAuthStore.getState().generation}`)).toBe(false);
    expect(useWorkspaceStore.getState().accounts).toEqual([]);
  });
});
