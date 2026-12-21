import { resetConsentMock } from './consentState.js';
import { resetOnboardingMock } from './onboardingState.js';
import { devices as deviceSeed } from './data/index.js';

/**
 * The state of the mock devices (Batch 17d): the only mutable part of the Settings mock. It follows the OpenAPI (backend/docs/openapi.yaml, read only): the list is the user's devices (removed ones are not listed),
 * a revoked device is REVOKED for good, and revoking the CURRENT device also ends the session (`currentSessionEnded`). A device belongs to the user.
 *
 * ASUMSI (not in the contract): `sessionsEnded` (1 per revoked device, as the mock has no real sessions behind a device) and that the mock does NOT end the mock session when the current device is revoked (the answer says it
 * did; tests of that case use runtime handlers). Reset after every test (test/mockServer.js) and by `bionsMock.resetSettings()` in the browser.
 */
const clone = (value) => structuredClone(value);
let devices = clone(deviceSeed);

export function resetSettingsMock({ devices: initial } = {}) {
  resetConsentMock(); // the consent decisions are part of the Settings mock (Batch 18c)
  resetOnboardingMock(); // so are the risk assessments, applications and accounts of the onboarding (Batch 18d)
  devices = initial ? clone(initial) : clone(deviceSeed);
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
