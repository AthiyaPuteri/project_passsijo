import { MOCK_NOW } from './anchor.js';
import { deepFreeze } from './freeze.js';

/**
 * The account data of Settings (Batch 17d): the devices (GET /api/v1/me/devices, schema Device), the notification preferences (schema NotificationPreference) and the consents (schema Consent).
 *
 * ASUMSI (the contract gives the shapes only): which devices exist, their labels and times, WHICH ONE IS `current` (the mock has no real device behind a session: device 1 is declared the current one),
 * which switches are on, which are locked, and which policies exist and what their status is. All names are fictional. Nothing here says anything about a real device or a real person.
 * The mock does not make the other users' devices invisible: like the notifications, it is one set for the mock customer.
 */
const BASE = Date.parse(MOCK_NOW);
const ago = (hours) => new Date(BASE - hours * 3_600_000).toISOString().replace('.000Z', 'Z');

const device = (deviceId, label, clientType, status, current, hoursSeen, hoursCreated) => ({
  deviceId,
  label,
  clientType,
  status,
  current,
  pushRegistered: false,
  createdAt: ago(hoursCreated),
  lastSeenAt: hoursSeen === null ? null : ago(hoursSeen),
  trustedAt: status === 'TRUSTED' ? ago(hoursCreated - 1) : null,
});

export const devices = deepFreeze([
  device(1, 'Laptop kantor (Peramban)', 'WEB', 'TRUSTED', true, 0, 720),
  device(2, 'Ponsel Android', 'MOBILE', 'TRUSTED', false, 26, 500),
  device(3, 'Tablet lama', 'MOBILE', 'PENDING', false, null, 100),
  device(4, null, null, 'TRUSTED', false, 300, 900),
]);

const CATEGORIES = ['ACCOUNT', 'ORDER', 'CASH', 'COMMUNITY', 'RESEARCH', 'SECURITY', 'SUPPORT', 'MARKETING'];
const REQUIRED_IN_APP = new Set(['ACCOUNT', 'SECURITY']);
const EMAIL_ON = new Set(['ACCOUNT', 'ORDER', 'SECURITY']);

export const notificationPreferences = deepFreeze(
  CATEGORIES.flatMap((category) => [
    { category, channel: 'IN_APP', enabled: category !== 'MARKETING', locked: REQUIRED_IN_APP.has(category), requiresConsent: category === 'MARKETING' ? 'MARKETING_COMMUNICATIONS' : null, consentGiven: category === 'MARKETING' ? false : null, deliveryAvailable: true },
    { category, channel: 'EMAIL', enabled: EMAIL_ON.has(category), locked: false, requiresConsent: category === 'MARKETING' ? 'MARKETING_COMMUNICATIONS' : null, consentGiven: category === 'MARKETING' ? false : null, deliveryAvailable: true },
    { category, channel: 'PUSH', enabled: false, locked: false, requiresConsent: category === 'MARKETING' ? 'MARKETING_COMMUNICATIONS' : null, consentGiven: category === 'MARKETING' ? false : null, deliveryAvailable: false },
  ]),
);

const consent = (policyId, purposeCode, policyKind, status, permitted, allowedActions, lastDecision) => ({
  purposeCode,
  policyKind,
  policyId,
  version: 1,
  textUri: `/policies/${policyId}/v1`,
  textSha256: 'a'.repeat(64),
  publishedAt: ago(2000),
  allowedActions,
  status,
  permitted,
  lastDecision,
});
const decision = (id, action) => ({ consentEventId: id, action, version: 1, decidedAt: ago(700) });

export const consents = deepFreeze([
  consent(1, 'TERMS_ACCEPTANCE', 'TERMS', 'ACCEPTED', true, ['ACCEPT', 'DECLINE'], decision(1, 'ACCEPT')),
  consent(2, 'MARKETING_COMMUNICATIONS', 'CONSENT', 'REVOKED', false, ['GRANT', 'REVOKE'], decision(2, 'REVOKE')),
  consent(3, 'OPTIONAL_ANALYTICS', 'CONSENT', 'NO_DECISION', false, ['GRANT', 'REVOKE'], null),
  consent(4, 'PORTFOLIO_AI', 'CONSENT', 'NO_DECISION', false, ['GRANT', 'REVOKE'], null),
  consent(5, 'ACCOUNT_LINK', 'CONSENT', 'OUTDATED', false, ['GRANT', 'REVOKE'], decision(3, 'GRANT')),
]);
