// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { consents, notificationPreferences } from '../mocks/data/index.js';
import { ERROR_CODES } from './appError.js';
import { createSettingsApi } from './settingsApi.js';

const transportOf = (data) => ({ get: vi.fn(async () => ({ data })) });
const ME = { userId: 1, username: 'raka_demo', role: 'CUSTOMER', status: 'ACTIVE', email: 'raka@example.test', emailVerified: true, staffRoles: [] };

describe('createSettingsApi (read only)', () => {
  it('needs a read transport and offers four reads and nothing that writes', () => {
    expect(() => createSettingsApi(null)).toThrow(TypeError);
    expect(Object.keys(createSettingsApi(transportOf({}))).sort()).toEqual(['getAccount', 'getPreferences', 'listConsents', 'listNotificationPreferences']);
  });
  it('reads the three endpoints with GET only and returns the normalized data', async () => {
    const calls = [];
    const transport = { get: vi.fn(async (path) => { calls.push(path); return { data: path === '/me' ? ME : { data: path.endsWith('preferences') ? notificationPreferences : consents } }; }) };
    const api = createSettingsApi(transport);
    expect((await api.getAccount()).username).toBe('raka_demo');
    expect(await api.listNotificationPreferences()).toHaveLength(24);
    expect(await api.listConsents()).toHaveLength(consents.length);
    expect(calls).toEqual(['/me', '/me/notification-preferences', '/me/consents']);
  });
  it('passes the abort signal on', async () => {
    const transport = transportOf({ data: [] });
    const signal = new AbortController().signal;
    await createSettingsApi(transport).listConsents({ signal });
    expect(transport.get).toHaveBeenCalledWith('/me/consents', { signal });
  });
  it('an answer that is not what the contract promises is INVALID_RESPONSE, for each read', async () => {
    for (const [method, body] of [['getAccount', { nope: 1 }], ['listNotificationPreferences', { data: 'x' }], ['listConsents', { data: [{ purposeCode: 'X' }] }], ['getPreferences', { languageCode: 'fr', theme: 'DARK', hideBalances: false, compactLayout: false }]]) {
      await expect(createSettingsApi(transportOf(body))[method]()).rejects.toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    }
  });
  it('a transport failure is passed on as it is', async () => {
    const boom = new Error('down');
    await expect(createSettingsApi({ get: async () => { throw boom; } }).listConsents()).rejects.toBe(boom);
  });
});
