// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { createAccountWriteMock } from '../test/accountWriteMock.js';
import { server } from '../mocks/server.js';
import { setupMockServer } from '../test/mockServer.js';
import { getAccountWriteApi, getDeviceApi } from './accountWriteSetup.js';

/** The composition root: the real app wiring (app client, app auth transport, read transport) against the isolated mock. */
setupMockServer();

beforeEach(() => {
  resetAuthStoreForTests();
  useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: 'token-wired' }));
});
afterEach(() => resetAuthStoreForTests());

describe('accountWriteSetup', () => {
  it('builds each service once and exposes only the closed set of operations', () => {
    const api = getAccountWriteApi();
    expect(getAccountWriteApi()).toBe(api);
    expect(getDeviceApi()).toBe(getDeviceApi());
    expect(Object.keys(api).sort()).toEqual(['addWatchlistItem', 'changeNotification', 'changePassword', 'createDefaultWatchlist', 'createWatchlist', 'decideConsent', 'deleteWatchlist', 'markAllNotificationsRead', 'markNotificationRead', 'removeWatchlistItem', 'renameDevice', 'requestStatement', 'revokeDevice', 'savePreferences']);
    expect(Object.isFrozen(api)).toBe(true);
    expect(Object.keys(getDeviceApi())).toEqual(['listDevices']);
  });

  it('sends a write with the session token, bound to the generation, through the app transport', async () => {
    const mock = createAccountWriteMock();
    server.use(...mock.handlers);
    const result = await getAccountWriteApi().markAllNotificationsRead({ generation: useAuthStore.getState().generation });
    expect(result.data).toEqual({ updated: 1 });
    expect(mock.calls[0].headers.authorization).toBe('Bearer token-wired');
    expect(mock.calls[0].headers['idempotency-key']).toBeUndefined();
  });

  it('reads the devices through the read transport (GET)', async () => {
    const mock = createAccountWriteMock();
    server.use(...mock.handlers);
    const devices = await getDeviceApi().listDevices();
    expect(devices.map((d) => d.current)).toEqual([true, false]);
    expect(mock.calls.map((c) => c.method)).toEqual(['GET']);
  });
});
