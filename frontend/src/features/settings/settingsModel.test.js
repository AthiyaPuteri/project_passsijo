// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { describeAccount, describeChangeError, describeConsents, describeCurrentDevice, describeDevices, describePasswordError, describeRevokeError, deviceStateIn, summarizeChannels } from './settingsModel.js';

const device = (id, over = {}) => ({ deviceId: id, label: `D${id}`, clientType: 'WEB', status: 'TRUSTED', current: false, pushRegistered: false, createdAt: '2026-12-01T00:00:00Z', lastSeenAt: null, trustedAt: null, ...over });
const FRESH = { stale: false, writing: false };

describe('describeAccount (only what GET /me carries)', () => {
  it('names the fields of the contract and says "Belum tersedia" for what is missing', () => {
    expect(describeAccount({ username: 'a', email: 'a@x.test', emailVerified: true, status: 'ACTIVE' })).toMatchObject({ username: 'a', emailLabel: 'a@x.test', emailVerifiedLabel: 'Terverifikasi', statusLabel: 'Aktif' });
    expect(describeAccount({ username: 'a', email: null, emailVerified: false, status: null })).toMatchObject({ emailLabel: 'Belum tersedia', emailVerifiedLabel: null, statusLabel: 'Belum tersedia' });
    expect(describeAccount({ username: 'a', email: 'a@x.test', emailVerified: false, status: 'SUSPENDED' })).toMatchObject({ emailVerifiedLabel: 'Belum diverifikasi', statusLabel: 'Ditangguhkan' });
  });
  it('has no display name (the contract has none)', () => {
    expect(Object.keys(describeAccount({ username: 'a', email: null, emailVerified: false, status: null })).join()).not.toMatch(/displayName/i);
  });
});

describe('describeDevices (K4: removal only for a verified non-current device)', () => {
  it('exactly one current: the others may be removed, the current one may not', () => {
    const rows = describeDevices([device(1, { current: true }), device(2), device(3)], FRESH);
    expect(rows.map((r) => r.revoke.available)).toEqual([false, true, true]);
    expect(rows[0].revoke.reason).toMatch(/sesi ini/);
    expect(rows[1].revoke).toEqual({ available: true, disabled: false, reason: null });
  });
  it('no current: nothing may be removed', () => {
    expect(describeDevices([device(1), device(2)], FRESH).every((r) => !r.revoke.available)).toBe(true);
  });
  it('two current: nothing may be removed', () => {
    expect(describeDevices([device(1, { current: true }), device(2, { current: true }), device(3)], FRESH).every((r) => !r.revoke.available)).toBe(true);
  });
  it('nothing is inferred from the label, type or dates: a device called "Perangkat ini" that is not current is just another device', () => {
    const rows = describeDevices([device(1, { current: true, label: 'x' }), device(2, { label: 'Perangkat ini (sesi ini)', createdAt: '2030-01-01T00:00:00Z', clientType: 'WEB' })], FRESH);
    expect(rows[1].current).toBe(false);
    expect(rows[1].revoke.available).toBe(true);
  });
  it('a stale list offers no removal; a running write disables every button', () => {
    const stale = describeDevices([device(1, { current: true }), device(2)], { stale: true, writing: false });
    expect(stale[1].revoke).toMatchObject({ available: false, disabled: true });
    expect(stale[1].revoke.reason).toMatch(/tidak terbaru/);
    const writing = describeDevices([device(1, { current: true }), device(2)], { stale: false, writing: true });
    expect(writing[1].revoke).toMatchObject({ available: true, disabled: true });
  });
  it('names unknown things as unknown, never guesses', () => {
    const [row] = describeDevices([device(1, { label: null, clientType: null, status: 'PENDING', current: true })], FRESH);
    expect(row).toMatchObject({ name: 'Perangkat tanpa nama', typeLabel: 'Jenis tidak diketahui', statusLabel: 'Menunggu verifikasi' });
  });
  it('describeCurrentDevice explains a list that has no usable current device, and is silent otherwise', () => {
    expect(describeCurrentDevice([])).toBeNull();
    expect(describeCurrentDevice([device(1, { current: true }), device(2)])).toBeNull();
    expect(describeCurrentDevice([device(1)])).toMatch(/belum dapat dipastikan/);
    expect(describeCurrentDevice([device(1, { current: true }), device(2, { current: true })])).toMatch(/lebih dari satu/);
  });
  it('deviceStateIn: a removed device is not listed', () => {
    expect(deviceStateIn([device(1)], 2)).toBe('gone');
    expect(deviceStateIn([device(1), device(2)], 2)).toBe('listed');
    expect(deviceStateIn(null, 2)).toBe('unknown');
  });
  it('describeRevokeError gives words, never the server text', () => {
    expect(describeRevokeError({ code: 'DEVICE_NOT_FOUND', status: 404, message: 'raw' })).toMatch(/tidak ditemukan/);
    expect(describeRevokeError({ code: 'INVALID_REQUEST' })).toMatch(/tidak dapat dikeluarkan dari sini/);
    expect(describeRevokeError({ code: 'TOKEN_EXPIRED' })).toMatch(/kedaluwarsa/);
    expect(describeRevokeError({ status: 429 })).toMatch(/Terlalu banyak/);
    expect(describeRevokeError({ status: 403 })).toMatch(/tidak diizinkan/);
    expect(describeRevokeError({ code: 'INVALID_RESPONSE' })).toMatch(/tidak dapat dibaca/);
    expect(describeRevokeError(new Error('raw text'))).not.toMatch(/raw text/);
  });
});

describe('describePasswordError', () => {
  const NOW = Date.parse('2026-12-28T03:00:00Z');
  const refusedAs = (issue) => ({ status: 400, code: 'VALIDATION_FAILED', details: { fieldErrors: [{ field: 'newPassword', issue }] } });
  it('says it at the field it is about, or above the form; a lost answer is never "failed"', () => {
    expect(describePasswordError({ status: 403, code: 'CURRENT_PASSWORD_WRONG' }, NOW)).toEqual({ tone: 'error', field: 'currentPassword', text: 'Sandi sekarang salah' });
    expect(describePasswordError(refusedAs('SAME_AS_CURRENT'), NOW, 'en')).toMatchObject({ field: 'newPassword', text: 'Choose a password that differs from the current one' });
    expect(describePasswordError(refusedAs('TOO_SHORT'), NOW).text).toMatch(/terlalu pendek/);
    expect(describePasswordError(refusedAs('TOO_LONG'), NOW).text).toMatch(/Maksimal 72 byte/);
    expect(describePasswordError({ status: 429, retryAfterSeconds: 600 }, NOW)).toMatchObject({ field: null, text: 'Terlalu banyak percobaan. Anda bisa mencoba lagi pukul 10.10 WIB.' });
    expect(describePasswordError({ status: 503, outcomeUncertain: true }, NOW)).toMatchObject({ tone: 'uncertain', field: null });
    expect(describePasswordError(new Error('raw text'), NOW)).toMatchObject({ tone: 'error', field: null, text: 'Perubahan belum disimpan. Coba lagi.' });
  });
});

const row = (channel, over = {}) => ({ category: 'ORDER', channel, enabled: true, locked: false, requiresConsent: null, consentGiven: null, deliveryAvailable: true, ...over });

describe('summarizeChannels (s32: Di BIONS, Email, Push)', () => {
  it('no row: every channel is "Belum tersedia"', () => {
    expect(summarizeChannels([]).map((c) => c.status)).toEqual(['Belum tersedia', 'Belum tersedia', 'Belum tersedia']);
  });
  it('all enabled and deliverable is Aktif; none is Nonaktif; some is partial with the numbers', () => {
    expect(summarizeChannels([row('IN_APP'), row('IN_APP', { category: 'CASH' })])[0]).toMatchObject({ status: 'Aktif', tone: 'aktif' });
    expect(summarizeChannels([row('EMAIL', { enabled: false })])[1]).toMatchObject({ status: 'Nonaktif' });
    expect(summarizeChannels([row('EMAIL'), row('EMAIL', { category: 'CASH', enabled: false })])[1].status).toBe('Sebagian aktif (1 dari 2 jenis)');
  });
  it('a channel that is not deliverable is never "Aktif", even with switches on (the contract: push switches are kept for later)', () => {
    expect(summarizeChannels([row('PUSH', { deliveryAvailable: false })])[2]).toMatchObject({ status: 'Belum tersedia', tone: 'netral' });
  });
  it('the switches of a channel: a required one is locked, one that lacks its consent says so, and an undelivered channel has none', () => {
    const [inApp, , push] = summarizeChannels([row('IN_APP', { category: 'SECURITY', locked: true }), row('IN_APP'), row('IN_APP', { category: 'MARKETING', enabled: false, consentGiven: false }), row('PUSH', { deliveryAvailable: false })]);
    expect(inApp.rows).toEqual([
      { category: 'SECURITY', label: 'Keamanan (wajib)', enabled: true, locked: true },
      { category: 'ORDER', label: 'Order', enabled: true, locked: false },
      { category: 'MARKETING', label: 'Info dan promosi (perlu izin di bawah)', enabled: false, locked: false },
    ]);
    expect(push.rows).toEqual([]);
  });
});

describe('describeConsents', () => {
  const consent = (over) => ({ purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', version: 2, status: 'ACCEPTED', permitted: true, allowedActions: ['ACCEPT', 'DECLINE'], publishedAt: null, lastDecision: null, ...over });
  it('newer terms are only mentioned: this customer is not asked to accept them again', () => {
    const of = (item) => describeConsents([consent(item)], () => null)[0].status.label;
    expect(of({ policyKind: 'TERMS', status: 'OUTDATED' })).toBe('Ada versi baru');
    expect(of({ policyKind: 'CONSENT', status: 'OUTDATED' })).toBe('Perlu diputuskan ulang');
  });

  it('names the policy and the status in words, and keeps no link', () => {
    const [a, b] = describeConsents([consent({ lastDecision: { action: 'ACCEPT', version: 2, decidedAt: '2026-12-01T00:00:00Z' } }), consent({ purposeCode: 'PORTFOLIO_AI', status: 'NO_DECISION' })], () => null);
    expect(a).toMatchObject({ label: 'Syarat dan ketentuan', version: 2, decidedAt: '2026-12-01T00:00:00Z' });
    expect(a.status).toEqual({ label: 'Disetujui', tone: 'aktif' });
    expect(b).toMatchObject({ label: 'Analisis portofolio dengan AI', decidedAt: null });
    expect(b.status.label).toBe('Belum ada keputusan');
    expect(JSON.stringify([a, b])).not.toMatch(/uri|http/i);
  });
  it('an optional consent is given only when its text can be read, and is always withdrawn; the terms are not decided here', () => {
    const optional = (over) => consent({ purposeCode: 'PORTFOLIO_AI', policyKind: 'CONSENT', status: 'NO_DECISION', permitted: false, allowedActions: ['GRANT', 'REVOKE'], ...over });
    const changeOf = (item, text) => describeConsents([item], () => text)[0].change;
    expect(changeOf(optional(), 'AI boleh …')).toBe('GRANT');
    expect(changeOf(optional(), null)).toBeNull();
    expect(changeOf(optional({ status: 'GRANTED', permitted: true }), null)).toBe('REVOKE');
    expect(changeOf(consent(), 'teks')).toBeNull();
  });
  it('describeChangeError gives words, never the server text', () => {
    expect(describeChangeError({ code: 'POLICY_VERSION_OUTDATED', status: 409 })).toMatch(/versi baru/);
    expect(describeChangeError({ code: 'TOKEN_EXPIRED', status: 401 })).toMatch(/kedaluwarsa/);
    expect(describeChangeError({ status: 429 })).toMatch(/Terlalu banyak/);
    expect(describeChangeError(new Error('raw text'))).toBe('Perubahan belum disimpan. Coba lagi.');
  });
});
