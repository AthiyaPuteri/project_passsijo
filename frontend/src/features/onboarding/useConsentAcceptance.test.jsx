// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../../mocks/auth/index.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { useConsentAcceptance } from './useConsentAcceptance.js';

/** The hook refuses to record anything while there is no authoritative terms text, whatever calls it (D-04). */
setupMockServer();
const posts = [];
const observe = ({ request }) => { if (request.method === 'POST') posts.push(request.url); };
const terms = { purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', policyId: 1, version: 1, status: 'NO_DECISION', permitted: false, allowedActions: ['ACCEPT', 'DECLINE'], lastDecision: null };

beforeEach(() => {
  resetAuthStoreForTests();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  useAuthStore.getState().setSession(sessionOf(CUSTOMER));
  posts.length = 0;
  server.events.on('request:start', observe);
});
afterEach(() => {
  server.events.removeListener('request:start', observe);
  resetAuthStoreForTests();
  vi.unstubAllEnvs();
});

describe('useConsentAcceptance', () => {
  it('does nothing when the content is not available: accept() sends no request and shows no notice', async () => {
    const refresh = vi.fn();
    const { result } = renderHook(() => useConsentAcceptance({ terms, contentAvailable: false, refresh }));
    await act(async () => { await result.current.accept(); });
    await act(async () => { await result.current.accept(); });
    expect(posts).toEqual([]);
    expect(result.current.busy).toBe(false);
    expect(result.current.notice).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does nothing without a terms policy, or when the server does not allow ACCEPT', async () => {
    for (const given of [null, { ...terms, allowedActions: ['DECLINE'] }, { ...terms, allowedActions: undefined }]) {
      const { result } = renderHook(() => useConsentAcceptance({ terms: given, contentAvailable: true, refresh: vi.fn() }));
      await act(async () => { await result.current.accept(); });
      expect(posts).toEqual([]);
    }
  });

  it('with the content and an allowed action, ONE explicit call sends ONE request', async () => {
    const { result } = renderHook(() => useConsentAcceptance({ terms, contentAvailable: true, refresh: vi.fn() }));
    await act(async () => { await Promise.all([result.current.accept(), result.current.accept()]); });
    expect(posts).toHaveLength(1);
  });
});
