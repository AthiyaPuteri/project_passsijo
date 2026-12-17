// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { setupMockServer } from '../../test/mockServer.js';
import { authClock, createChallenge, createSession, getDeviceStatus, issueAccessToken, listSessions, readRefreshCookie, recordFailedLogin, setRefreshCookie, trustDevice } from './index.js';

// No reset of its own: the shared test setup (setupMockServer) must leave nothing behind between tests.
setupMockServer();

describe('the shared test setup resets the mock authentication after every test', () => {
  it.each([[1], [2], [3], [4]])('test %i starts from an empty state and leaves a lot behind', () => {
    expect(listSessions()).toEqual([]);
    expect(readRefreshCookie()).toBeNull();
    expect(getDeviceStatus(2)).toBe('NEW');
    expect(authClock.frozen).toBe(false);
    createSession({ userId: 1 });
    issueAccessToken(1);
    setRefreshCookie('mock-refresh.left.behind');
    trustDevice(2);
    createChallenge({ userId: 2, purpose: 'NEW_DEVICE_SIGN_IN' });
    for (let i = 0; i < 5; i += 1) recordFailedLogin(1);
    authClock.set('2030-01-01T00:00:00Z');
  });

  it('and the first ids count from 1 again in every test', () => {
    expect(createSession({ userId: 1 }).sessionId).toBe(1);
    expect(issueAccessToken(1).token).toBe('mock-access.1.1');
  });
});
