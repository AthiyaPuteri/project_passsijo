import { listConsentsFor, resetConsentMock } from './consentState.js';
import { resetOnboardingMock } from './onboardingState.js';
import { devices as deviceSeed, notificationPreferences } from './data/index.js';

/**
 * The state of the Settings mock (Batch 17d): the devices, and per customer the notification switches and the display preferences. It follows the OpenAPI (backend/docs/openapi.yaml, read only): the list is the user's devices (removed ones are not listed),
 * a revoked device is REVOKED for good, and revoking the CURRENT device also ends the session (`currentSessionEnded`). A device belongs to the user.
 *
 * ASUMSI (not in the contract): `sessionsEnded` (1 per revoked device, as the mock has no real sessions behind a device) and that the mock does NOT end the mock session when the current device is revoked (the answer says it
 * did; tests of that case use runtime handlers). Reset after every test (test/mockServer.js) and by `bionsMock.resetSettings()` in the browser.
 */
const clone = (value) => structuredClone(value);
let devices = clone(deviceSeed);
const switches = new Map(); // the caller -> `CATEGORY:CHANNEL` -> what they chose
const preferences = new Map(); // the caller -> their display preferences
const DEFAULT_PREFERENCES = Object.freeze({ languageCode: 'id', hideBalances: false, textScale: 1, theme: 'SYSTEM', compactLayout: false, updatedAt: null });

export function resetSettingsMock({ devices: initial } = {}) {
  resetConsentMock(); // the consent decisions are part of the Settings mock (Batch 18c)
  resetOnboardingMock(); // so are the risk assessments, applications and accounts of the onboarding (Batch 18d)
  devices = initial ? clone(initial) : clone(deviceSeed);
  switches.clear();
  preferences.clear();
}

export function listDevices() {
  return clone([...devices].sort((a, b) => Date.parse(b.lastSeenAt ?? b.createdAt) - Date.parse(a.lastSeenAt ?? a.createdAt)));
}

/** @returns {{ deviceId: number, status: 'REVOKED', sessionsEnded: number, currentSessionEnded: boolean } | null} null when the device does not exist (or was already removed) */
export function revokeDevice(deviceId) {
  const found = devices.find((device) => device.deviceId === deviceId);
  if (!found) return null;
  devices = devices.filter((device) => device.deviceId !== deviceId);
  return { deviceId, status: 'REVOKED', sessionsEnded: 1, currentSessionEnded: found.current };
}

/** The device with its new name, or null when it does not exist. */
export function renameDevice(deviceId, label) {
  const found = devices.find((device) => device.deviceId === deviceId);
  if (!found) return null;
  found.label = label.trim();
  return clone(found);
}

/** The switches of `userId`; marketing also says whether the consent it needs is given now. */
export function listSwitches(userId) {
  const given = new Map(listConsentsFor(userId).map((consent) => [consent.purposeCode, consent.permitted]));
  return notificationPreferences.map((row) => ({
    ...row,
    enabled: switches.get(userId)?.get(`${row.category}:${row.channel}`) ?? row.enabled,
    consentGiven: row.requiresConsent === null ? null : given.get(row.requiresConsent) === true,
  }));
}

/** All changes or none, as the backend does. @returns {{ problem: string } | { rows: object[] }} */
export function changeSwitches(userId, changes) {
  for (const change of changes) {
    const row = notificationPreferences.find((item) => item.category === change.category && item.channel === change.channel);
    if (!row) return { problem: 'NOTIFICATION_CHANNEL_NOT_OFFERED' };
    if (row.locked && !change.enabled) return { problem: 'NOTIFICATION_REQUIRED' };
  }
  const mine = switches.get(userId) ?? new Map();
  for (const change of changes) mine.set(`${change.category}:${change.channel}`, change.enabled);
  switches.set(userId, mine);
  return { rows: listSwitches(userId) };
}

export const readPreferences = (userId) => ({ ...(preferences.get(userId) ?? DEFAULT_PREFERENCES) });

export function savePreferences(userId, changes) {
  preferences.set(userId, { ...readPreferences(userId), ...changes, updatedAt: new Date().toISOString() });
  return readPreferences(userId);
}
