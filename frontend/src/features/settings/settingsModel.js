import { translate } from '../../i18n/translate.js';
import { evaluateDeviceRevocation } from '../../utils/deviceContract.js';
import { SETTINGS_MESSAGES } from './messages.js';

const wordsOf = (language) => (key, values) => translate(SETTINGS_MESSAGES, language, key, values);

/**
 * Pure rules of the Settings screens (Batch 17d). No React, no network, no store. Every word comes from a field of the contract (utils/deviceContract.js, utils/settingsContract.js, utils/authContract.js); nothing is made up.
 */

// ---------------------------------------------------------------- account (GET /me)

const ACCOUNT_STATUSES = ['ACTIVE', 'SUSPENDED', 'CLOSED'];

/**
 * The account fields the GET /me answer really carries: username, e-mail (and whether it is verified) and status. There is no display name in the contract (K3: nothing is invented; "Nama tampilan" stays CONTRACT PENDING).
 * @param {{ username: string, email: string | null, emailVerified: boolean, status: string | null }} account
 */
export function describeAccount(account, language = 'id') {
  const say = wordsOf(language);
  return {
    username: account.username,
    email: account.email,
    emailLabel: account.email === null ? say('missing') : account.email,
    emailVerified: account.email !== null && account.emailVerified === true,
    emailVerifiedLabel: account.email === null ? null : say(account.emailVerified ? 'email.verified' : 'email.unverified'),
    statusLabel: ACCOUNT_STATUSES.includes(account.status) ? say(`account.${account.status}`) : say('missing'),
  };
}

// ---------------------------------------------------------------- devices (GET /me/devices)

const CLIENT_TYPES = ['WEB', 'MOBILE'];
const DEVICE_STATUSES = ['TRUSTED', 'PENDING'];

/** Why a device can not be removed from here, in words (the reasons of utils/deviceContract.js evaluateDeviceRevocation). */
const REVOKE_REASONS = ['CURRENT_DEVICE_UNKNOWN', 'CURRENT_DEVICE_AMBIGUOUS', 'IS_CURRENT_DEVICE', 'DEVICE_NOT_LISTED'];

/**
 * One row of the device list. `revoke.available` follows K4 and the 17a rule, from THIS list read: exactly one device says `current: true` and this one is not it. The list must also be fresh (not stale: a read that
 * failed after an earlier success leaves older data on screen) and no other write may be running. Nothing is inferred from the label, the type or the dates.
 * @param {ReturnType<typeof import('../../utils/deviceContract.js').normalizeDevices>} devices
 * @param {{ stale: boolean, writing: boolean }} state
 */
export function describeDevices(devices, { stale, writing }, language = 'id') {
  const say = wordsOf(language);
  return devices.map((device) => {
    const verdict = evaluateDeviceRevocation(devices, device.deviceId);
    let reason = verdict.available || !REVOKE_REASONS.includes(verdict.reason) ? null : say(`revoke.${verdict.reason}`);
    let available = verdict.available;
    if (available && stale) {
      available = false;
      reason = say('revoke.stale');
    }
    return {
      id: device.deviceId,
      name: device.label ?? say('device.unnamed'),
      typeLabel: CLIENT_TYPES.includes(device.clientType) ? say(`client.${device.clientType}`) : say('client.unknown'),
      trusted: device.status === 'TRUSTED',
      statusLabel: DEVICE_STATUSES.includes(device.status) ? say(`device.${device.status}`) : undefined,
      current: device.current,
      lastSeenAt: device.lastSeenAt,
      createdAt: device.createdAt,
      revoke: { available, disabled: !available || writing, reason },
    };
  });
}

/** A sentence for the whole list when no device can be recognised as this session's (or several are). Null when the list is usable. */
export function describeCurrentDevice(devices, language = 'id') {
  const current = devices.filter((device) => device.current).length;
  if (devices.length === 0) return null;
  if (current === 0) return wordsOf(language)('revoke.CURRENT_DEVICE_UNKNOWN');
  if (current > 1) return wordsOf(language)('revoke.CURRENT_DEVICE_AMBIGUOUS');
  return null;
}

/** Whether a fresh list proves the device is gone (removed devices are not listed). 'gone', 'listed' or 'unknown' (no list). */
export function deviceStateIn(devices, deviceId) {
  if (!Array.isArray(devices)) return 'unknown';
  return devices.some((device) => device.deviceId === deviceId) ? 'listed' : 'gone';
}

/** Words for a failed removal. A string, never the server's own text. */
export function describeRevokeError(error, language = 'id') {
  const status = error?.status ?? null;
  const code = error?.code ?? '';
  const say = (key) => translate(SETTINGS_MESSAGES, language, `error.${key}`);
  if (code === 'INVALID_REQUEST') return say('INVALID_REQUEST');
  if (code === 'DEVICE_NOT_FOUND' || status === 404) return say('notFound');
  if (code === 'TOKEN_EXPIRED' || code === 'INVALID_RESPONSE') return say(code);
  if (status === 429) return say('429');
  if (status === 401 || status === 403) return say('denied');
  return say('failed');
}

// ---------------------------------------------------------------- notification preferences (GET /me/notification-preferences)

export const CHANNELS = Object.freeze([
  Object.freeze({ id: 'IN_APP' }),
  Object.freeze({ id: 'EMAIL' }),
  Object.freeze({ id: 'PUSH' }),
]); // their words: channel.<id> of messages.js

/**
 * One line per channel (FigCraft s32 "Di BIONS / Email / Push"), from the rows of the contract. Nothing is promised that the server did not say:
 *   no row at all           -> "Belum tersedia" (the server did not offer the channel)
 *   no row is deliverable   -> "Belum tersedia" (`deliveryAvailable` is false for all: for PUSH the contract says the switches are only kept for later)
 *   every row enabled       -> "Aktif"; none enabled -> "Nonaktif"; otherwise "Sebagian aktif (n dari m jenis)"
 * `locked` rows are counted separately ("n wajib"): a required notice is not a choice. Rows that are enabled but not deliverable are not described as active.
 * @param {ReturnType<typeof import('../../utils/settingsContract.js').normalizeNotificationPreferences>} preferences
 */
export function summarizeChannels(preferences, language = 'id') {
  const say = wordsOf(language);
  return CHANNELS.map((channel) => {
    const rows = preferences.filter((row) => row.channel === channel.id);
    const deliverable = rows.filter((row) => row.deliveryAvailable);
    const enabled = deliverable.filter((row) => row.enabled).length;
    const locked = deliverable.filter((row) => row.locked).length;
    let status;
    let tone;
    if (rows.length === 0 || deliverable.length === 0) {
      status = say('channel.none');
      tone = 'netral';
    } else if (enabled === deliverable.length) {
      status = say('channel.on');
      tone = 'aktif';
    } else if (enabled === 0) {
      status = say('channel.off');
      tone = 'netral';
    } else {
      status = say('channel.some', { on: enabled, total: deliverable.length });
      tone = 'netral';
    }
    return { id: channel.id, label: say(`channel.${channel.id}`), status, tone, locked, total: deliverable.length };
  });
}

// ---------------------------------------------------------------- consents (GET /me/consents)

const PURPOSES = ['TERMS_ACCEPTANCE', 'MARKETING_COMMUNICATIONS', 'OPTIONAL_ANALYTICS', 'PORTFOLIO_AI', 'ACCOUNT_LINK', 'WONDR_IDENTITY_SHARE', 'WONDR_PORTFOLIO_DISPLAY'];
const CONSENT_TONE = Object.freeze({ NO_DECISION: 'netral', OUTDATED: 'menunggu', GRANTED: 'aktif', REVOKED: 'netral', ACCEPTED: 'aktif', DECLINED: 'netral' });

/** @param {ReturnType<typeof import('../../utils/settingsContract.js').normalizeConsents>} consents */
export function describeConsents(consents, language = 'id') {
  const say = wordsOf(language);
  return consents.map((consent) => {
    const status = Object.hasOwn(CONSENT_TONE, consent.status ?? '') ? consent.status : 'NO_DECISION';
    return {
    id: consent.purposeCode,
    label: PURPOSES.includes(consent.purposeCode) ? say(`purpose.${consent.purposeCode}`) : consent.purposeCode,
    version: consent.version,
    status: { label: say(`consent.${status}`), tone: CONSENT_TONE[status] },
    decidedAt: consent.lastDecision?.decidedAt ?? null,
    publishedAt: consent.publishedAt,
    };
  });
}
