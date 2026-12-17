// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SIGN_OUT_MARKER_KEY,
  SIGN_OUT_MARKER_TTL_MS,
  readSignOutMarker,
  removeSignOutMarker,
  writeSignOutMarker,
} from './signOutMarker.js';

const NOW = Date.parse('2026-12-15T09:00:00.000Z');
const isoAt = (offset) => new Date(NOW + offset).toISOString();
const valid = { v: 1, at: isoAt(0) };
const seed = (value) => localStorage.setItem(SIGN_OUT_MARKER_KEY, JSON.stringify(value));

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('marker contract', () => {
  it('reports absent only when getItem confirms the key is missing', () => {
    expect(readSignOutMarker()).toEqual({ status: 'absent', allowsAutomaticRecovery: true });
  });

  it('writes exactly the version and current timestamp to one application key', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    expect(writeSignOutMarker({ accessToken: 'private-token', userId: 24 })).toEqual({ status: 'written', marker: valid });
    expect(setItem).toHaveBeenCalledExactlyOnceWith('bions:auth:signout-pending', JSON.stringify(valid));
    expect(localStorage.length).toBe(1);
    expect(readSignOutMarker()).toEqual({ status: 'valid', marker: valid, allowsAutomaticRecovery: false });
    expect(removeSignOutMarker()).toEqual({ status: 'removed' });
    expect(readSignOutMarker()).toEqual({ status: 'absent', allowsAutomaticRecovery: true });
  });

  it('accepts a valid UTC timestamp without fractional seconds', () => {
    const marker = { v: 1, at: '2026-12-15T09:00:00Z' };
    seed(marker);
    expect(readSignOutMarker()).toEqual({ status: 'valid', marker, allowsAutomaticRecovery: false });
  });

  it('classifies the seven-day boundary without clearing the key', () => {
    expect(SIGN_OUT_MARKER_TTL_MS).toBe(604_800_000);
    const justBefore = { v: 1, at: isoAt(-SIGN_OUT_MARKER_TTL_MS + 1) };
    seed(justBefore);
    expect(readSignOutMarker()).toEqual({ status: 'valid', marker: justBefore, allowsAutomaticRecovery: false });

    for (const age of [SIGN_OUT_MARKER_TTL_MS, SIGN_OUT_MARKER_TTL_MS + 1]) {
      const marker = { v: 1, at: isoAt(-age) };
      seed(marker);
      expect(readSignOutMarker()).toEqual({ status: 'stale', marker, allowsAutomaticRecovery: false });
      expect(localStorage.getItem(SIGN_OUT_MARKER_KEY)).toBe(JSON.stringify(marker));
    }
  });

  it.each([
    ['empty', ''],
    ['invalid JSON', '{"v":'],
    ['null', 'null'],
    ['array', '[]'],
    ['unknown version', JSON.stringify({ ...valid, v: 2 })],
    ['string version', JSON.stringify({ ...valid, v: '1' })],
    ['missing own version', JSON.stringify({ at: valid.at, __proto__: { v: 1 } })],
    ['missing timestamp', JSON.stringify({ v: 1 })],
    ['epoch instead of ISO', JSON.stringify({ ...valid, at: NOW })],
    ['invalid instant', JSON.stringify({ ...valid, at: '2026-02-30T09:00:00Z' })],
    ['ambiguous timezone', JSON.stringify({ ...valid, at: '2026-12-15T09:00:00' })],
    ['future timestamp', JSON.stringify({ ...valid, at: isoAt(8 * 24 * 3600 * 1000) })],
    ['additional arbitrary field', JSON.stringify({ ...valid, extra: true })],
  ])('classifies %s as malformed without clearing the key', (_label, raw) => {
    localStorage.setItem(SIGN_OUT_MARKER_KEY, raw);
    expect(readSignOutMarker()).toEqual({ status: 'malformed', allowsAutomaticRecovery: false });
    expect(localStorage.getItem(SIGN_OUT_MARKER_KEY)).toBe(raw);
  });

  it.each(['accessToken', 'refreshToken', 'cookie', 'userId', 'username', 'sessionId', 'sessionEnd', 'sessionExpiresAt', 'operationId', 'deviceKey', 'password'])(
    'rejects additional sensitive field %s and never returns its value', (field) => {
      seed({ ...valid, [field]: 'sensitive-value' });
      expect(readSignOutMarker()).toEqual({ status: 'malformed', allowsAutomaticRecovery: false });
    },
  );
});

describe('storage failure paths', () => {
  it('handles a SecurityError while resolving the storage object itself', () => {
    vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
    expect(readSignOutMarker()).toEqual({ status: 'unavailable', reason: 'SECURITY_ERROR', allowsAutomaticRecovery: false });
    expect(writeSignOutMarker()).toEqual({ status: 'unavailable', reason: 'SECURITY_ERROR' });
    expect(removeSignOutMarker()).toEqual({ status: 'unavailable', reason: 'SECURITY_ERROR' });
  });

  it('keeps getItem denial distinct from a confirmed missing key', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
    expect(readSignOutMarker()).toEqual({ status: 'unavailable', reason: 'SECURITY_ERROR', allowsAutomaticRecovery: false });
  });

  it('reports the quota failure and leaves the old marker in place', () => {
    const old = { v: 1, at: isoAt(-60_000) };
    seed(old);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    expect(writeSignOutMarker()).toEqual({ status: 'unavailable', reason: 'QUOTA_EXCEEDED' });
    expect(readSignOutMarker()).toEqual({ status: 'valid', marker: old, allowsAutomaticRecovery: false });
  });

  it('reports a removeItem denial and continues to read the marker as blocking', () => {
    seed(valid);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
    expect(removeSignOutMarker()).toEqual({ status: 'unavailable', reason: 'SECURITY_ERROR' });
    expect(readSignOutMarker()).toEqual({ status: 'valid', marker: valid, allowsAutomaticRecovery: false });
  });

  it('sanitizes unexpected storage failures', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('private details'); });
    expect(readSignOutMarker()).toEqual({ status: 'unavailable', reason: 'STORAGE_ERROR', allowsAutomaticRecovery: false });
  });

  it('reports an unavailable API without writing to another storage or a memory marker', () => {
    const fallback = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn(), open: vi.fn() };
    const cookieWrite = vi.spyOn(Document.prototype, 'cookie', 'set');
    vi.stubGlobal('localStorage', undefined);
    vi.stubGlobal('sessionStorage', fallback);
    vi.stubGlobal('indexedDB', fallback);

    expect(readSignOutMarker()).toEqual({ status: 'unavailable', reason: 'STORAGE_UNAVAILABLE', allowsAutomaticRecovery: false });
    expect(writeSignOutMarker()).toEqual({ status: 'unavailable', reason: 'STORAGE_UNAVAILABLE' });
    expect(removeSignOutMarker()).toEqual({ status: 'unavailable', reason: 'STORAGE_UNAVAILABLE' });
    for (const operation of Object.values(fallback)) expect(operation).not.toHaveBeenCalled();
    expect(cookieWrite).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
    expect(readSignOutMarker()).toEqual({ status: 'absent', allowsAutomaticRecovery: true });
  });

  it('reports an incomplete storage adapter without treating it as an empty store', () => {
    vi.stubGlobal('localStorage', {});
    expect(readSignOutMarker()).toEqual({ status: 'unavailable', reason: 'STORAGE_UNAVAILABLE', allowsAutomaticRecovery: false });
  });
});
