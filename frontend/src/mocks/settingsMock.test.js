// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { notificationPreferences } from './data/index.js';
import { normalizeDevices } from '../utils/deviceContract.js';
import { normalizeConsents, normalizeNotificationPreferences } from '../utils/settingsContract.js';
import { setScenario } from './scenarios.js';
import { listDevices, resetSettingsMock, revokeDevice } from './settingsState.js';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';

setupMockServer();
const client = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
const fail = (promise) => promise.then(() => { throw new Error('should have failed'); }, (error) => error);

describe('the Settings mock state (devices)', () => {
  afterEach(() => resetSettingsMock());
  it('lists devices the contract accepts, with exactly one current device, the most recently used first', () => {
    const devices = normalizeDevices({ data: listDevices() });
    expect(devices.filter((d) => d.current)).toHaveLength(1);
    expect(devices.map((d) => d.deviceId)).toEqual([1, 2, 3, 4]);
  });
  it('revoking removes the device for good and says whether the current session ended; an unknown or already removed device is null', () => {
    expect(revokeDevice(2)).toEqual({ deviceId: 2, status: 'REVOKED', sessionsEnded: 1, currentSessionEnded: false });
    expect(listDevices().map((d) => d.deviceId)).not.toContain(2);
    expect(revokeDevice(2)).toBeNull();
    expect(revokeDevice(999)).toBeNull();
    expect(revokeDevice(1).currentSessionEnded).toBe(true);
  });
  it('reset restores the seed, and the seed itself is never changed by a removal', () => {
    revokeDevice(3);
    resetSettingsMock();
    expect(listDevices()).toHaveLength(4);
  });
  it('the mock list is a copy: changing it changes nothing', () => {
    listDevices()[0].label = 'changed';
    expect(listDevices().find((d) => d.deviceId === 1).label).not.toBe('changed');
  });
});

describe('the Settings mock handlers (through a real HTTP client; NOT the real backend)', () => {
  afterEach(() => setScenario('success'));
  it('GET /me/devices, /me/notification-preferences and /me/consents answer what the contract promises', async () => {
    expect(normalizeDevices((await client.get('/me/devices')).data)).toHaveLength(4);
    expect(normalizeNotificationPreferences((await client.get('/me/notification-preferences')).data)).toHaveLength(24);
    expect(normalizeConsents((await client.get('/me/consents')).data)).toHaveLength(5);
  });
  it('POST /me/devices/{id}/revoke: 200 with the removal, 404 DEVICE_NOT_FOUND for another one, 400 for a bad id', async () => {
    expect((await client.post('/me/devices/3/revoke')).data).toMatchObject({ deviceId: 3, status: 'REVOKED', currentSessionEnded: false });
    expect((await fail(client.post('/me/devices/3/revoke'))).code).toBe('DEVICE_NOT_FOUND');
    expect((await fail(client.post('/me/devices/0/revoke'))).status).toBe(400);
    expect((await client.get('/me/devices')).data.data.map((d) => d.deviceId)).not.toContain(3);
  });
  it('PATCH /me/devices/{id}: 200 with the new name, 404 for an unknown device, 400 for a bad name', async () => {
    expect((await client.patch('/me/devices/2', { label: ' Ponsel lama ' })).data).toMatchObject({ deviceId: 2, label: 'Ponsel lama' });
    expect((await client.get('/me/devices')).data.data.find((d) => d.deviceId === 2).label).toBe('Ponsel lama');
    expect((await fail(client.patch('/me/devices/99', { label: 'x' }))).code).toBe('DEVICE_NOT_FOUND');
    for (const body of [{}, { label: ' ' }, { label: 'x'.repeat(61) }, { label: 'x', trusted: true }]) expect((await fail(client.patch('/me/devices/2', body))).status).toBe(400);
  });
  it('PUT /me/notification-preferences changes all of them or none: a required one refuses the whole request', async () => {
    const switchOf = async (category, channel) => (await client.get('/me/notification-preferences')).data.data.find((row) => row.category === category && row.channel === channel).enabled;
    const locked = notificationPreferences.find((row) => row.locked);
    const wanted = { category: 'COMMUNITY', channel: 'EMAIL', enabled: true };
    expect((await fail(client.put('/me/notification-preferences', { preferences: [wanted, { category: locked.category, channel: locked.channel, enabled: false }] }))).code).toBe('NOTIFICATION_REQUIRED');
    expect(await switchOf('COMMUNITY', 'EMAIL')).toBe(false);
    expect((await client.put('/me/notification-preferences', { preferences: [wanted] })).data.data).toHaveLength(24);
    expect(await switchOf('COMMUNITY', 'EMAIL')).toBe(true);
    expect((await fail(client.put('/me/notification-preferences', { preferences: [] }))).status).toBe(400);
  });
  it('GET and PUT /me/preferences: the defaults until something is saved, then what was saved', async () => {
    expect((await client.get('/me/preferences')).data).toMatchObject({ theme: 'SYSTEM', languageCode: 'id', updatedAt: null });
    expect((await client.put('/me/preferences', { theme: 'DARK' })).data).toMatchObject({ theme: 'DARK', languageCode: 'id' });
    expect((await client.get('/me/preferences')).data.updatedAt).not.toBeNull();
    expect((await fail(client.put('/me/preferences', { theme: 'BLUE' }))).status).toBe(400);
  });
  it('the scenario domain "settings": an error refuses (nothing changes), empty gives empty lists', async () => {
    setScenario({ name: 'error', status: 503, domains: ['settings'] });
    expect((await fail(client.post('/me/devices/2/revoke'))).status).toBe(503);
    expect((await fail(client.get('/me/devices'))).status).toBe(503);
    setScenario({ name: 'empty', domains: ['settings'] });
    expect((await client.get('/me/devices')).data.data).toEqual([]);
    setScenario('success');
    expect(listDevices().map((d) => d.deviceId)).toContain(2);
  });
});
