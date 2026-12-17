import { isValidId } from './identifiers.js';

/**
 * Pure helpers for the device endpoints (Batch 17a). Source of the contract: backend/docs/openapi.yaml (read only):
 * GET /me/devices (schema Device) and POST /me/devices/{deviceId}/revoke.
 *
 * What the OpenAPI GUARANTEES: every Device has `current` (boolean, "True for the device of this session") and `status` (PENDING | TRUSTED);
 * revoking "the current device also ends this session"; the revoke answer carries `currentSessionEnded`.
 * What the OpenAPI does NOT say (observed in the backend source, devices.service.js, read only, and therefore not a contract): `current` is computed from the
 * session's device, and "sessions from before slice E1 have none", so for such a session NO device is `current`.
 *
 * Consequence (Batch 17a): the current device is only known when exactly ONE device of a fresh list says `current: true`. With none or several, revocation stays
 * unavailable. Nothing is inferred from the label, the clientType, the user agent or the creation date.
 *
 * No React, no store, no network.
 */

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const MAX_DEVICES = 200;
const DEVICE_STATUSES = ['PENDING', 'TRUSTED'];
const CLIENT_TYPES = ['WEB', 'MOBILE'];

function fail(message) {
  throw new TypeError(`Invalid device data: ${message}`);
}

const nullableText = (value, name) => {
  if (value === null) return null;
  if (typeof value !== 'string' || value.length > 200) fail(`${name} must be text or null`);
  return value;
};

/** @returns {Array<{ deviceId: number, label: string | null, clientType: string | null, status: string, current: boolean, pushRegistered: boolean, createdAt: string, lastSeenAt: string | null, trustedAt: string | null }>} */
export function normalizeDevices(body) {
  if (!isObject(body) || !Array.isArray(body.data)) fail('data must be a list');
  if (body.data.length > MAX_DEVICES) fail('too many devices');
  const devices = body.data.map((raw) => {
    if (!isObject(raw)) fail('a device must be an object');
    if (!isValidId(raw.deviceId)) fail('deviceId must be a positive whole number');
    if (!DEVICE_STATUSES.includes(raw.status)) fail('status is not one of the contract values');
    if (typeof raw.current !== 'boolean') fail('current must be true or false');
    if (typeof raw.pushRegistered !== 'boolean') fail('pushRegistered must be true or false');
    if (raw.clientType !== null && !CLIENT_TYPES.includes(raw.clientType)) fail('clientType is not one of the contract values');
    if (typeof raw.createdAt !== 'string' || raw.createdAt === '') fail('createdAt must be text');
    return {
      deviceId: raw.deviceId,
      label: nullableText(raw.label, 'label'),
      clientType: raw.clientType,
      status: raw.status,
      current: raw.current,
      pushRegistered: raw.pushRegistered,
      createdAt: raw.createdAt,
      lastSeenAt: nullableText(raw.lastSeenAt ?? null, 'lastSeenAt'),
      trustedAt: nullableText(raw.trustedAt ?? null, 'trustedAt'),
    };
  });
  if (new Set(devices.map((device) => device.deviceId)).size !== devices.length) fail('a device is listed twice');
  return devices;
}

/**
 * Whether a device may be revoked from this screen, from ONE list read (the caller reads it fresh).
 * @param {ReturnType<typeof normalizeDevices>} devices
 * @param {number} deviceId
 * @returns {{ available: boolean, reason: null | 'CURRENT_DEVICE_UNKNOWN' | 'CURRENT_DEVICE_AMBIGUOUS' | 'IS_CURRENT_DEVICE' | 'DEVICE_NOT_LISTED' }}
 */
export function evaluateDeviceRevocation(devices, deviceId) {
  const current = devices.filter((device) => device.current);
  if (current.length === 0) return { available: false, reason: 'CURRENT_DEVICE_UNKNOWN' };
  if (current.length > 1) return { available: false, reason: 'CURRENT_DEVICE_AMBIGUOUS' };
  const target = devices.find((device) => device.deviceId === deviceId);
  if (!target) return { available: false, reason: 'DEVICE_NOT_LISTED' };
  if (target.current) return { available: false, reason: 'IS_CURRENT_DEVICE' };
  return { available: true, reason: null };
}
