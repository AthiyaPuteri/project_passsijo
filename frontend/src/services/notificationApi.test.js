// @vitest-environment node
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { server } from '../mocks/server.js';
import { addNotification } from '../mocks/notificationState.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { setupMockServer } from '../test/mockServer.js';
import { ERROR_CODES } from './appError.js';
import { createAuthTransport } from './authTransport.js';
import { readAuthSnapshot } from './authTransportSetup.js';
import { createHttpClient } from './httpClient.js';
import { createNotificationApi } from './notificationApi.js';

/** The notification service on the REAL HTTP client and auth transport against the mock API (MSW; follows the OpenAPI, is not the backend). */
setupMockServer();
beforeEach(() => {
  resetAuthStoreForTests();
  useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: 'token-notif' }));
});
afterEach(() => resetAuthStoreForTests());

const api = () => {
  const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1' }), getAuth: readAuthSnapshot });
  return createNotificationApi({ get: (path, options = {}) => transport.get(path, { ...options, auth: 'bearer' }) });
};
const settle = (promise) => promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));

describe('listNotifications', () => {
  it('reads one page, newest first, with the server\'s unread count of ALL notifications', async () => {
    const first = await api().listNotifications({ page: 1, pageSize: 10 });
    expect(first).toMatchObject({ page: 1, pageSize: 10, total: 23, unreadCount: 10 });
    expect(first.items.map((item) => item.notificationId)).toEqual([23, 22, 21, 20, 19, 18, 17, 16, 15, 14]);
    const third = await api().listNotifications({ page: 3, pageSize: 10 });
    expect(third.items.map((item) => item.notificationId)).toEqual([3, 2, 1]);
    expect(third.unreadCount).toBe(10); // not only this page
  });

  it('unreadOnly keeps the unread ones; the Bearer token is sent; the query is the contract\'s', async () => {
    let seen;
    server.use(http.get('*/api/v1/notifications', ({ request }) => {
      seen = { auth: request.headers.get('Authorization'), search: new URL(request.url).search };
      return HttpResponse.json({ data: [], page: 1, pageSize: 5, total: 0, unreadCount: 0 });
    }));
    await api().listNotifications({ unreadOnly: true, page: 1, pageSize: 5 });
    expect(seen).toEqual({ auth: 'Bearer token-notif', search: '?page=1&pageSize=5&unreadOnly=true' });
    const unread = await (async () => { server.resetHandlers(); return api().listNotifications({ unreadOnly: true, page: 1, pageSize: 20 }); })();
    expect(unread.items.every((item) => item.readAt === null)).toBe(true);
    expect(unread.total).toBe(10);
  });

  it('a page that is not the one asked for, an unreadable body and a notification of the wrong shape are INVALID_RESPONSE', async () => {
    for (const body of [
      { data: [], page: 2, pageSize: 10, total: 0, unreadCount: 0 },
      { data: 'x', page: 1, pageSize: 10, total: 0, unreadCount: 0 },
      { data: [{ notificationId: 1 }], page: 1, pageSize: 10, total: 1, unreadCount: 1 },
    ]) {
      server.use(http.get('*/api/v1/notifications', () => HttpResponse.json(body)));
      const result = await settle(api().listNotifications({ page: 1, pageSize: 10 }));
      expect(result.error.code).toBe(ERROR_CODES.INVALID_RESPONSE);
    }
  });

  it('a failure keeps its own status and code (401 TOKEN_EXPIRED is the transport\'s business, not renewed here)', async () => {
    server.use(http.get('*/api/v1/notifications', () => HttpResponse.json({ error: { code: 'VALIDATION_FAILED', message: 'x', details: [], requestId: 'r' } }, { status: 400 })));
    const result = await settle(api().listNotifications({ page: 1, pageSize: 10 }));
    expect([result.error.status, result.error.code]).toEqual([400, 'VALIDATION_FAILED']);
  });

  it('is a read: the service has one function, and a notification that arrives is in the next read', async () => {
    expect(Object.keys(api())).toEqual(['listNotifications']);
    const before = await api().listNotifications({ page: 1, pageSize: 5 });
    addNotification({ title: 'Baru' });
    const after = await api().listNotifications({ page: 1, pageSize: 5 });
    expect(after.unreadCount).toBe(before.unreadCount + 1);
  });

  it('needs a read transport', () => {
    expect(() => createNotificationApi()).toThrow(TypeError);
  });
});
