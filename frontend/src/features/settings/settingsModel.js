import { evaluateDeviceRevocation } from '../../utils/deviceContract.js';

/**
 * Pure rules of the Settings screens (Batch 17d). No React, no network, no store. Every word comes from a field of the contract (utils/deviceContract.js, utils/settingsContract.js, utils/authContract.js); nothing is made up.
 */

// ---------------------------------------------------------------- account (GET /me)

const ACCOUNT_STATUS = Object.freeze({ ACTIVE: 'Aktif', SUSPENDED: 'Ditangguhkan', CLOSED: 'Ditutup' });

/**
 * The account fields the GET /me answer really carries: username, e-mail (and whether it is verified) and status. There is no display name in the contract (K3: nothing is invented; "Nama tampilan" stays CONTRACT PENDING).
 * @param {{ username: string, email: string | null, emailVerified: boolean, status: string | null }} account
 */
export function describeAccount(account) {
  return {
    username: account.username,
    email: account.email,
    emailLabel: account.email === null ? 'Belum tersedia' : account.email,
    emailVerifiedLabel: account.email === null ? null : account.emailVerified ? 'Terverifikasi' : 'Belum diverifikasi',
    statusLabel: account.status === null ? 'Belum tersedia' : ACCOUNT_STATUS[account.status] ?? 'Belum tersedia',
  };
}

// ---------------------------------------------------------------- devices (GET /me/devices)

const CLIENT_TYPE = Object.freeze({ WEB: 'Peramban web', MOBILE: 'Aplikasi seluler' });
const DEVICE_STATUS = Object.freeze({ TRUSTED: 'Dipercaya', PENDING: 'Menunggu verifikasi' });

/** Why a device can not be removed from here, in words (the reasons of utils/deviceContract.js evaluateDeviceRevocation). */
const REVOKE_REASON = Object.freeze({
  CURRENT_DEVICE_UNKNOWN: 'Perangkat sesi ini belum dapat dipastikan, jadi perangkat lain tidak dapat dikeluarkan dari sini.',
  CURRENT_DEVICE_AMBIGUOUS: 'Server menandai lebih dari satu perangkat sebagai sesi ini, jadi tidak ada perangkat yang dapat dikeluarkan dari sini.',
  IS_CURRENT_DEVICE: 'Ini perangkat sesi ini. Untuk mengakhiri sesi ini gunakan "Keluar".',
  DEVICE_NOT_LISTED: 'Perangkat tidak ada di daftar.',
});

/**
 * One row of the device list. `revoke.available` follows K4 and the 17a rule, from THIS list read: exactly one device says `current: true` and this one is not it. The list must also be fresh (not stale: a read that
 * failed after an earlier success leaves older data on screen) and no other write may be running. Nothing is inferred from the label, the type or the dates.
 * @param {ReturnType<typeof import('../../utils/deviceContract.js').normalizeDevices>} devices
 * @param {{ stale: boolean, writing: boolean }} state
 */
export function describeDevices(devices, { stale, writing }) {
  return devices.map((device) => {
    const verdict = evaluateDeviceRevocation(devices, device.deviceId);
    let reason = verdict.available ? null : REVOKE_REASON[verdict.reason] ?? null;
    let available = verdict.available;
    if (available && stale) {
      available = false;
      reason = 'Daftar perangkat mungkin sudah tidak terbaru. Muat ulang dahulu.';
    }
    return {
      id: device.deviceId,
      name: device.label ?? 'Perangkat tanpa nama',
      typeLabel: device.clientType === null ? 'Jenis tidak diketahui' : CLIENT_TYPE[device.clientType],
      statusLabel: DEVICE_STATUS[device.status],
      current: device.current,
      lastSeenAt: device.lastSeenAt,
      createdAt: device.createdAt,
      revoke: { available, disabled: !available || writing, reason },
    };
  });
}

/** A sentence for the whole list when no device can be recognised as this session's (or several are). Null when the list is usable. */
export function describeCurrentDevice(devices) {
  const current = devices.filter((device) => device.current).length;
  if (devices.length === 0) return null;
  if (current === 0) return REVOKE_REASON.CURRENT_DEVICE_UNKNOWN;
  if (current > 1) return REVOKE_REASON.CURRENT_DEVICE_AMBIGUOUS;
  return null;
}

/** Whether a fresh list proves the device is gone (removed devices are not listed). 'gone', 'listed' or 'unknown' (no list). */
export function deviceStateIn(devices, deviceId) {
  if (!Array.isArray(devices)) return 'unknown';
  return devices.some((device) => device.deviceId === deviceId) ? 'listed' : 'gone';
}

/** Words for a failed removal. A string, never the server's own text. */
export function describeRevokeError(error) {
  const status = error?.status ?? null;
  const code = error?.code ?? '';
  if (code === 'INVALID_REQUEST') return 'Perangkat ini tidak dapat dikeluarkan dari sini. Daftar dimuat ulang.';
  if (code === 'DEVICE_NOT_FOUND' || status === 404) return 'Perangkat tidak ditemukan. Mungkin sudah dikeluarkan. Daftar dimuat ulang.';
  if (code === 'TOKEN_EXPIRED') return 'Sesi Anda baru saja kedaluwarsa dan perangkat belum dikeluarkan. Sesi sedang diperbarui; ulangi tindakan Anda.';
  if (code === 'INVALID_RESPONSE') return 'Jawaban server tidak dapat dibaca.';
  if (status === 429) return 'Terlalu banyak permintaan. Coba lagi sebentar lagi.';
  if (status === 401 || status === 403) return 'Perubahan tidak diizinkan untuk sesi ini.';
  return 'Perangkat belum dapat dikeluarkan. Coba lagi.';
}

// ---------------------------------------------------------------- notification preferences (GET /me/notification-preferences)

export const CHANNELS = Object.freeze([
  Object.freeze({ id: 'IN_APP', label: 'Di BIONS' }),
  Object.freeze({ id: 'EMAIL', label: 'Email' }),
  Object.freeze({ id: 'PUSH', label: 'Push' }),
]);

/**
 * One line per channel (FigCraft s32 "Di BIONS / Email / Push"), from the rows of the contract. Nothing is promised that the server did not say:
 *   no row at all           -> "Belum tersedia" (the server did not offer the channel)
 *   no row is deliverable   -> "Belum tersedia" (`deliveryAvailable` is false for all: for PUSH the contract says the switches are only kept for later)
 *   every row enabled       -> "Aktif"; none enabled -> "Nonaktif"; otherwise "Sebagian aktif (n dari m jenis)"
 * `locked` rows are counted separately ("n wajib"): a required notice is not a choice. Rows that are enabled but not deliverable are not described as active.
 * @param {ReturnType<typeof import('../../utils/settingsContract.js').normalizeNotificationPreferences>} preferences
 */
export function summarizeChannels(preferences) {
  return CHANNELS.map((channel) => {
    const rows = preferences.filter((row) => row.channel === channel.id);
    const deliverable = rows.filter((row) => row.deliveryAvailable);
    const enabled = deliverable.filter((row) => row.enabled).length;
    const locked = deliverable.filter((row) => row.locked).length;
    let status;
    let tone;
    if (rows.length === 0 || deliverable.length === 0) {
      status = 'Belum tersedia';
      tone = 'netral';
    } else if (enabled === deliverable.length) {
      status = 'Aktif';
      tone = 'aktif';
    } else if (enabled === 0) {
      status = 'Nonaktif';
      tone = 'netral';
    } else {
      status = `Sebagian aktif (${enabled} dari ${deliverable.length} jenis)`;
      tone = 'menunggu';
    }
    return { id: channel.id, label: channel.label, status, tone, locked, total: deliverable.length };
  });
}

// ---------------------------------------------------------------- consents (GET /me/consents)

const PURPOSE_LABEL = Object.freeze({
  TERMS_ACCEPTANCE: 'Syarat dan ketentuan',
  MARKETING_COMMUNICATIONS: 'Informasi dan promosi',
  OPTIONAL_ANALYTICS: 'Analitik opsional',
  PORTFOLIO_AI: 'Analisis portofolio dengan AI',
  ACCOUNT_LINK: 'Menautkan akun',
  WONDR_IDENTITY_SHARE: 'Berbagi identitas (Wondr)',
  WONDR_PORTFOLIO_DISPLAY: 'Menampilkan portofolio (Wondr)',
});
const CONSENT_STATUS = Object.freeze({
  NO_DECISION: { label: 'Belum ada keputusan', tone: 'netral' },
  OUTDATED: { label: 'Perlu diputuskan ulang', tone: 'menunggu' },
  GRANTED: { label: 'Diizinkan', tone: 'aktif' },
  REVOKED: { label: 'Dicabut', tone: 'netral' },
  ACCEPTED: { label: 'Disetujui', tone: 'aktif' },
  DECLINED: { label: 'Ditolak', tone: 'netral' },
});

/** @param {ReturnType<typeof import('../../utils/settingsContract.js').normalizeConsents>} consents */
export function describeConsents(consents) {
  return consents.map((consent) => ({
    id: consent.purposeCode,
    label: PURPOSE_LABEL[consent.purposeCode] ?? consent.purposeCode,
    version: consent.version,
    status: CONSENT_STATUS[consent.status] ?? CONSENT_STATUS.NO_DECISION,
    decidedAt: consent.lastDecision?.decidedAt ?? null,
    publishedAt: consent.publishedAt,
  }));
}
