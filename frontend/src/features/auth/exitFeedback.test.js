import { describe, expect, it } from 'vitest';
import { describeExit, describeExitNotice } from './exitFeedback.js';

const base = { serverConfirmed: 'unknown', localCleared: false, logoutStarted: false };

describe('describeExit: the result of the sign-out service, read as it is (Batch 8f-1)', () => {
  it.each([
    ['confirmed by the server and cleared locally', { serverConfirmed: true, localCleared: true, logoutStarted: true }],
    ['the server said the session had already ended, cleared locally', { serverConfirmed: 'alreadyEnded', localCleared: true, logoutStarted: true }],
    ['unconfirmed after the request, cleared locally', { serverConfirmed: 'unknown', localCleared: true, logoutStarted: true, warning: 'x' }],
    ['the cookie belonged to another user: cleared, nothing sent', { ...base, localCleared: true, error: { code: 'REFRESH_USER_MISMATCH' } }],
  ])('done, with no text of its own (the login page tells the user): %s', (_name, result) => {
    expect(describeExit(result)).toEqual({ kind: 'done', message: null });
  });

  it.each([
    ['confirmed but a newer session exists', { serverConfirmed: true, localCleared: false, logoutStarted: true }],
    ['already ended but a newer session exists', { serverConfirmed: 'alreadyEnded', localCleared: false, logoutStarted: true }],
    ['unconfirmed but a newer session exists', { serverConfirmed: 'unknown', localCleared: false, logoutStarted: true }],
    ['stopped because the context changed before the request', { ...base, error: { code: 'REQUEST_ABORTED' } }],
  ])('superseded: says nothing about the newer session: %s', (_name, result) => {
    expect(describeExit(result)).toEqual({ kind: 'superseded', message: null });
  });

  it.each([
    ['SIGN_OUT_MARKER_BLOCKED', /proses keluar sebelumnya belum selesai.*Anda masih masuk.*Muat ulang/],
    ['SIGN_OUT_MARKER_READ_FAILED', /tidak mengizinkan penyimpanan.*Anda masih masuk/],
    ['SIGN_OUT_MARKER_WRITE_FAILED', /tidak mengizinkan penyimpanan.*Anda masih masuk/],
    ['REFRESH_LOCK_UNAVAILABLE', /tidak dapat dijalankan dengan aman.*Anda masih masuk/],
    ['AUTH_LOCK_UNAVAILABLE', /tidak dapat dijalankan dengan aman.*Anda masih masuk/],
    ['REQUEST_TIMEOUT', /terlalu lama menunggu.*Anda masih masuk/],
    ['NETWORK_ERROR', /belum berhasil dijalankan.*Anda masih masuk/],
    ['REFRESH_TOKEN_INVALID', /belum berhasil dijalankan.*Anda masih masuk/],
    ['SOMETHING_NEW', /belum berhasil dijalankan.*Anda masih masuk/],
    [undefined, /belum berhasil dijalankan.*Anda masih masuk/],
  ])('notStarted (%s): says the user is still signed in', (code, pattern) => {
    const out = describeExit({ ...base, error: { code } });
    expect(out.kind).toBe('notStarted');
    expect(out.message).toMatch(pattern);
  });

  it('never says the exit worked when nothing was sent, and never mentions secrets', () => {
    for (const code of ['SIGN_OUT_MARKER_BLOCKED', 'REQUEST_TIMEOUT', 'AUTH_LOCK_UNAVAILABLE', 'X']) {
      const { message } = describeExit({ ...base, error: { code, status: 500, requestId: 'req-1' } });
      expect(message).not.toMatch(/berhasil keluar|sudah keluar|token|cookie|Bearer|req-1|500/i);
    }
  });

  it('reads a missing or odd result as "not started": never as success', () => {
    for (const odd of [null, undefined, {}, 'ok', { localCleared: 'yes' }, { serverConfirmed: true }]) {
      expect(describeExit(odd).kind).toBe('notStarted');
    }
  });

  it('imports only words (pure): its word list, the pure translate of src/i18n, and the notice words', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const imports = [...readFileSync(join(import.meta.dirname, 'exitFeedback.js'), 'utf8').matchAll(/^import .* from '([^']+)';$/gm)].map((match) => match[1]).sort();
    expect(imports).toEqual(['../../i18n/translate.js', '../../utils/sessionNotice.js', './messages.js']);
  });
});

describe('describeExitNotice (Batch 8f-2): the /login notice by its kind', () => {
  const notice = (kind, reason, message) => ({ kind, reason, message });

  it('signedOut SIGNED_OUT is the plain success with the orders note; nothing about other devices', () => {
    const shown = describeExitNotice(notice('signedOut', 'SIGNED_OUT', 'Anda sudah keluar'));
    expect(shown).toEqual({ tone: 'info', title: 'Anda sudah keluar', detail: expect.stringContaining('Order yang sudah dikirim') });
    expect(JSON.stringify(shown)).not.toMatch(/perangkat|semua sesi|cookie/i);
  });

  it('signedOut because the server had already ended it: its words only, no orders note', () => {
    expect(describeExitNotice(notice('signedOut', 'SESSION_ENDED', 'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.')))
      .toEqual({ tone: 'info', title: 'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.' });
  });

  it('signOutUnconfirmed is a warning', () => {
    expect(describeExitNotice(notice('signOutUnconfirmed', 'SIGN_OUT_UNCONFIRMED', 'Server belum mengonfirmasi.')).tone).toBe('warning');
  });

  it('sessionEnded, unknown kinds and odd input are nothing: never read as a successful sign-out', () => {
    for (const odd of [notice('sessionEnded', 'SESSION_EXPIRED', 'x'), notice('other', 'SIGNED_OUT', 'Anda sudah keluar'), notice(undefined, 'SIGNED_OUT', 'x'),
      notice('signedOut', 'SIGNED_OUT', ''), notice('signedOut', 'SIGNED_OUT', 5), null, undefined, 'signedOut', {}]) {
      expect(describeExitNotice(odd)).toBeNull();
    }
  });
});
