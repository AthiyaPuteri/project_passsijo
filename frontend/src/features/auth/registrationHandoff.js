import { USERNAME_PATTERN } from '../../utils/registerContract.js';

/**
 * What /register hands to /login (Batch 18b), as pure functions. The handoff is router state: `{ registered: boolean, username?: string }`. It carries the
 * user name only (not secret) and NEVER a password, a token or an address. It is read once, and the login route clears it.
 */

const NOTICES = Object.freeze({
  created: {
    tone: 'info',
    title: 'Akun Anda sudah dibuat.',
    detail: 'Masuk dengan nama pengguna dan sandi yang baru Anda buat. Dari perangkat baru, kami akan meminta kode yang dikirim ke email Anda.',
  },
  uncertain: {
    tone: 'warning',
    title: 'Status pendaftaran belum dapat dipastikan.',
    detail: 'Coba masuk dengan nama pengguna dan sandi yang Anda buat. Jika belum bisa, periksa kembali isian pendaftaran atau hubungi Bantuan.',
  },
});

/**
 * @param {unknown} state `location.state` of the login route
 * @returns {{ username: string, notice: { tone: 'info' | 'warning', title: string, detail: string } } | null} null when there is no (valid) handoff
 */
export function readRegistrationHandoff(state) {
  if (state === null || typeof state !== 'object' || Array.isArray(state)) return null;
  if (typeof state.registered !== 'boolean') return null;
  const username = typeof state.username === 'string' && USERNAME_PATTERN.test(state.username) ? state.username : '';
  return { username, notice: state.registered ? NOTICES.created : NOTICES.uncertain };
}
