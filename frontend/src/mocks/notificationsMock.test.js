// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';
import { addNotification, resetNotificationMock } from './notificationState.js';
import { resetScenario, setScenario } from './scenarios.js';

/** The in-memory mock of the notifications (Batch 17c), through a real HTTP client. It follows the OpenAPI; it is NOT the real backend. */
setupMockServer();
const client = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
const fail = (promise) => promise.then(() => { throw new Error('should have failed'); }, (error) => error);
afterEach(() => { resetScenario(); resetNotificationMock(); });

describe('GET /notifications', () => {
  it('newest first, paged on the server, unreadCount of ALL, unreadOnly filters', async () => {
    const first = (await client.get('/notifications', { query: { page: 1, pageSize: 5 } })).data;
    expect(first).toMatchObject({ page: 1, pageSize: 5, total: 23, unreadCount: 10 });
    expect(first.data.map((n) => n.notificationId)).toEqual([23, 22, 21, 20, 19]);
    const unread = (await client.get('/notifications', { query: { unreadOnly: true, page: 1, pageSize: 100 } })).data;
    expect(unread.total).toBe(10);
    expect(unread.data.every((n) => n.readAt === null)).toBe(true);
    const beyond = (await client.get('/notifications', { query: { page: 9, pageSize: 10 } })).data;
    expect(beyond.data).toEqual([]);
    expect(beyond.unreadCount).toBe(10);
  });

  it('400 for a bad unreadOnly, page or pageSize; every field of the contract is there; a link is a path without /app', async () => {
    expect((await fail(client.get('/notifications', { query: { unreadOnly: 'maybe' } }))).status).toBe(400);
    expect((await fail(client.get('/notifications', { query: { page: 0 } }))).status).toBe(400);
    expect((await fail(client.get('/notifications', { query: { pageSize: 101 } }))).status).toBe(400);
    const { data } = (await client.get('/notifications', { query: { page: 1, pageSize: 100 } })).data;
    for (const n of data) {
      expect(Object.keys(n).sort()).toEqual(['body', 'category', 'createdAt', 'deepLink', 'notificationId', 'readAt', 'title', 'type']);
      expect(n.deepLink === null || /^\/[a-z]/.test(n.deepLink)).toBe(true);
    }
  });
});

describe('the two POSTs', () => {
  it('read: 200 with the notification, reading it again keeps the FIRST read time, 404 for an unknown or invalid id', async () => {
    const one = (await client.post('/notifications/23/read')).data;
    expect(one.notificationId).toBe(23);
    expect(one.readAt).not.toBeNull();
    const again = (await client.post('/notifications/23/read')).data;
    expect(again.readAt).toBe(one.readAt);
    expect((await fail(client.post('/notifications/9999/read'))).code).toBe('NOTIFICATION_NOT_FOUND');
    expect((await fail(client.post('/notifications/0/read'))).status).toBe(400);
    expect((await client.get('/notifications', { query: { page: 1, pageSize: 1 } })).data.unreadCount).toBe(9);
  });

  it('read-all: { updated } counts only what was unread; a notification added afterwards is unread; "read-all" is never read as an id', async () => {
    expect((await client.post('/notifications/read-all')).data).toEqual({ updated: 10 });
    expect((await client.post('/notifications/read-all')).data).toEqual({ updated: 0 });
    addNotification({ title: 'Baru' });
    expect((await client.get('/notifications', { query: { page: 1, pageSize: 1 } })).data.unreadCount).toBe(1);
  });

  it('the scenarios of the domain apply: an error scenario refuses the writes and changes nothing; empty reads as empty', async () => {
    setScenario({ name: 'error', status: 503, domains: ['notifications'] });
    expect((await fail(client.post('/notifications/read-all'))).status).toBe(503);
    expect((await fail(client.get('/notifications'))).status).toBe(503);
    resetScenario();
    expect((await client.get('/notifications', { query: { page: 1, pageSize: 1 } })).data.unreadCount).toBe(10);
    setScenario({ name: 'empty', domains: ['notifications'] });
    expect((await client.get('/notifications')).data).toMatchObject({ data: [], total: 0, unreadCount: 0 });
  });

  it('no other notification write is mocked (no delete, no preferences)', async () => {
    expect((await fail(client.delete('/notifications/1'))).code).toBe('NETWORK_ERROR');
    expect((await fail(client.put('/me/notification-preferences', {}))).code).toBe('NETWORK_ERROR');
  });
});
