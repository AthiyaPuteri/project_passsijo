import { parseUtcInstant } from '../utils/dates.js';

export const SIGN_OUT_MARKER_KEY = 'bions:auth:signout-pending';
export const SIGN_OUT_MARKER_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const VERSION = 1;

/**
 * Internal primitive. The auth lifecycle caller must already hold the shared WEB auth lock.
 * These operations never acquire a lock, make a request or change authentication state.
 */
function accessStorage(method, ...values) {
  try {
    const storage = globalThis.localStorage;
    if (typeof storage?.[method] !== 'function') {
      return { status: 'unavailable', reason: 'STORAGE_UNAVAILABLE' };
    }
    return { status: 'ok', value: storage[method](SIGN_OUT_MARKER_KEY, ...values) };
  } catch (error) {
    let reason = 'STORAGE_ERROR';
    if (error?.name === 'SecurityError') reason = 'SECURITY_ERROR';
    if (error?.name === 'QuotaExceededError') reason = 'QUOTA_EXCEEDED';
    return { status: 'unavailable', reason };
  }
}

function parseMarker(value) {
  if (typeof value !== 'string') return null;
  let marker;
  try {
    marker = JSON.parse(value);
  } catch {
    return null;
  }
  if (!marker || typeof marker !== 'object' || Array.isArray(marker) ||
      Object.keys(marker).length !== 2 || !Object.hasOwn(marker, 'v') || !Object.hasOwn(marker, 'at') || marker.v !== VERSION) return null;

  const timestamp = parseUtcInstant(marker.at);
  if (timestamp === null) return null;
  const age = Date.now() - timestamp.getTime();
  if (age < 0) return null;

  return {
    status: age >= SIGN_OUT_MARKER_TTL_MS ? 'stale' : 'valid',
    marker: { v: VERSION, at: marker.at },
    allowsAutomaticRecovery: false,
  };
}

/** Requires the shared auth lock. Only a confirmed missing key clears the marker barrier. */
export function readSignOutMarker() {
  const result = accessStorage('getItem');
  if (result.status === 'unavailable') return { ...result, allowsAutomaticRecovery: false };
  if (result.value === null) return { status: 'absent', allowsAutomaticRecovery: true };
  return parseMarker(result.value) ?? { status: 'malformed', allowsAutomaticRecovery: false };
}

/** Requires the shared auth lock. The caller either verified who owns the cookie, or leaves without the server (signOutService.js). */
export function writeSignOutMarker() {
  const marker = { v: VERSION, at: new Date(Date.now()).toISOString() };
  const result = accessStorage('setItem', JSON.stringify(marker));
  return result.status === 'ok' ? { status: 'written', marker } : result;
}

/** Requires the shared auth lock and an authorized lifecycle decision to remove the marker. */
export function removeSignOutMarker() {
  const result = accessStorage('removeItem');
  return result.status === 'ok' ? { status: 'removed' } : result;
}
