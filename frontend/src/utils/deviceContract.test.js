// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { evaluateDeviceRevocation, normalizeDevices } from './deviceContract.js';

const device = (over = {}) => ({ deviceId: 1, label: 'Laptop', clientType: 'WEB', status: 'TRUSTED', current: false, pushRegistered: false, createdAt: '2026-12-01T01:00:00Z', lastSeenAt: null, trustedAt: null, ...over });

describe('normalizeDevices', () => {
  it('reads the Device schema and keeps nullable fields null', () => {
    const [one] = normalizeDevices({ data: [device({ label: null, clientType: null })] });
    expect(one).toMatchObject({ deviceId: 1, label: null, clientType: null, current: false, lastSeenAt: null, trustedAt: null });
  });
  it.each([
    ['a body that is not a list', { data: 'x' }],
    ['a device without `current`', { data: [{ ...device(), current: undefined }] }],
    ['`current` as text', { data: [device({ current: 'true' })] }],
    ['a status outside the contract', { data: [device({ status: 'REVOKED' })] }],
    ['a clientType outside the contract', { data: [device({ clientType: 'DESKTOP' })] }],
    ['an id that is not a positive whole number', { data: [device({ deviceId: '1' })] }],
    ['the same device twice', { data: [device(), device()] }],
  ])('refuses %s', (_name, body) => {
    expect(() => normalizeDevices(body)).toThrow(TypeError);
  });
});

describe('evaluateDeviceRevocation (the current device is only known from `current`, never from the label or the client type)', () => {
  const list = [device({ deviceId: 1, current: true }), device({ deviceId: 2 }), device({ deviceId: 3 })];
  it('allows another device when exactly one device is current', () => {
    expect(evaluateDeviceRevocation(list, 2)).toEqual({ available: true, reason: null });
  });
  it('never allows the current device', () => {
    expect(evaluateDeviceRevocation(list, 1)).toEqual({ available: false, reason: 'IS_CURRENT_DEVICE' });
  });
  it('keeps everything unavailable when no device is current (a session from before the device slice, or an unknown session)', () => {
    const none = list.map((d) => ({ ...d, current: false }));
    expect(evaluateDeviceRevocation(none, 2)).toEqual({ available: false, reason: 'CURRENT_DEVICE_UNKNOWN' });
  });
  it('keeps everything unavailable when several devices claim to be current', () => {
    const two = list.map((d) => ({ ...d, current: d.deviceId !== 3 }));
    expect(evaluateDeviceRevocation(two, 3)).toEqual({ available: false, reason: 'CURRENT_DEVICE_AMBIGUOUS' });
  });
  it('refuses a device that is not in the list', () => {
    expect(evaluateDeviceRevocation(list, 99)).toEqual({ available: false, reason: 'DEVICE_NOT_LISTED' });
  });
  it('does not guess from the label or the client type', () => {
    const named = [device({ deviceId: 1, label: 'Sesi ini', clientType: 'WEB' }), device({ deviceId: 2, label: 'Ponsel' })];
    expect(evaluateDeviceRevocation(named, 2).available).toBe(false);
  });
});
