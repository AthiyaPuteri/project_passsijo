// @vitest-environment jsdom
import { act, screen } from '@testing-library/react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { bootstrapSession } from './services/authRefreshSetup.js';
import { REFRESH_LOCK_NAME } from './services/refreshLock.js';
import { SIGN_OUT_MARKER_KEY } from './services/signOutMarker.js';
import { resetAuthStoreForTests, useAuthStore } from './stores/useAuthStore.js';
import { createFakeLockManager, installLocks } from './test/fakeLocks.js';
import { CUSTOMER } from './test/authFixtures.js';

vi.mock('./styles/index.css', () => ({}));
vi.mock('react-dom/client', async (importActual) => {
  const actual = await importActual();
  return { ...actual, createRoot: vi.fn(actual.createRoot) };
});

it('starts one marker gate from the real StrictMode entry point without blocking the first protected-route render', async () => {
  vi.stubEnv('VITE_API_MODE', 'real');
  vi.stubEnv('VITE_API_BASE_URL', '/api/v1');
  vi.stubEnv('VITE_APP_ENV', 'development');
  resetAuthStoreForTests();
  localStorage.clear();
  const previous = window.location.href;
  window.history.replaceState(null, '', '/app/simulasi-dan-akun-asli');
  document.body.innerHTML = '<div id="root"></div>';
  const manager = createFakeLockManager();
  const restoreLocks = installLocks(manager);
  const barrier = Promise.withResolvers();
  const held = manager.request(REFRESH_LOCK_NAME, () => barrier.promise);
  const storage = vi.spyOn(Storage.prototype, 'getItem');
  const profile = Promise.withResolvers();
  const newToken = 'bootstrap-test-token';
  const network = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    expect(manager.holder(REFRESH_LOCK_NAME)).not.toBeNull();
    if (url === '/api/v1/auth/refresh') {
      expect(init.method).toBe('POST');
      expect(init.headers.get('Authorization')).toBeNull();
      return Response.json({
        accessToken: newToken, tokenType: 'Bearer',
        accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
        refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
    }
    if (url === '/api/v1/watchlists') { // the Pantauan strip of the customer layout (Batch 10d): a read with the NEW token, after the session is restored
      expect(init.method ?? 'GET').toBe('GET');
      expect(init.headers.get('Authorization')).toBe('Bearer ' + newToken);
      return Response.json({ data: [] });
    }
    if (String(url).startsWith('/api/v1/notifications')) { // the bell of the customer layout (Batch 17c): a read with the NEW token, after the session is restored
      expect(init.method ?? 'GET').toBe('GET');
      expect(init.headers.get('Authorization')).toBe('Bearer ' + newToken);
      return Response.json({ data: [], page: 1, pageSize: 6, total: 0, unreadCount: 0 });
    }
    expect(url).toBe('/api/v1/me');
    expect(init.method).toBe('GET');
    expect(init.headers.get('Authorization')).toBe('Bearer ' + newToken);
    return profile.promise;
  });

  try {
    await act(async () => { await import('./main.jsx'); });
    expect(manager.waiting(REFRESH_LOCK_NAME)).toBe(1);
    expect(screen.getByText('Memeriksa sesi\u2026')).toBeInTheDocument();
    expect(screen.queryByText('Simulasi dan akun asli')).not.toBeInTheDocument();
    expect(storage.mock.calls.filter(([key]) => key === SIGN_OUT_MARKER_KEY)).toHaveLength(0);

    const flight = bootstrapSession();
    await act(async () => {
      barrier.resolve();
      await held;
      await vi.waitFor(() => expect(network).toHaveBeenCalledTimes(2));
    });
    expect(useAuthStore.getState()).toMatchObject({ status: 'checking', accessToken: null, user: null });
    expect(screen.queryByText('Simulasi dan akun asli')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Masuk' })).not.toBeInTheDocument();

    await act(async () => {
      profile.resolve(Response.json(CUSTOMER));
      expect(await flight).toEqual({ kind: 'restored' });
    });
    expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', user: CUSTOMER, accessToken: newToken });
    expect(screen.getByRole('heading', { name: 'Simulasi dan akun asli' })).toBeInTheDocument();
    expect(storage.mock.calls.filter(([key]) => key === SIGN_OUT_MARKER_KEY)).toHaveLength(1);
    expect(manager.events.filter(({ type }) => type === 'requested')).toHaveLength(2); // holder + app
    // The bootstrap itself still makes exactly two requests (refresh, then the profile); the only other calls are the app's own reads (Pantauan, notifications, preferences), and only after the restore.
    expect(network.mock.calls.filter(([url]) => !['/api/v1/watchlists', '/api/v1/me/preferences'].includes(url) && !String(url).startsWith('/api/v1/notifications'))).toHaveLength(2);
    expect(network.mock.calls.filter(([url]) => url === '/api/v1/watchlists').length).toBeGreaterThan(0);
    expect(localStorage.length + sessionStorage.length).toBe(0);
  } finally {
    profile.resolve(Response.json(CUSTOMER));
    barrier.resolve();
    await held;
    const root = createRoot.mock.results[0]?.value;
    if (root) act(() => root.unmount());
    restoreLocks();
    resetAuthStoreForTests();
    window.history.replaceState(null, '', previous);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  }
});
