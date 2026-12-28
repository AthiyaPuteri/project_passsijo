/**
 * Identitas sesi (guide §7.2 dan §8.3). `persist` menyimpan refresh token saja, di SecureStore; access token dan pengguna hanya di
 * memori. `set` mengembalikan Promise penyimpanannya: ditunggu bila token baru wajib sudah tersimpan.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { ApiError, configureSession } from '../services/apiClient';
import * as authService from '../services/authService';
import { forgetDeviceKey, getOrCreateDeviceKey, refreshTokenStorage } from '../services/secureStorage';

const STORAGE_KEY = 'bions.refreshToken';
/** Refresh yang sedang berjalan: hanya boleh satu. */
let refreshInFlight = null;
/** Penukaran refresh token yang sedang menunggu server. Logout membutuhkan token barunya. */
let rotationInFlight = null;
/** Naik tiap sesi mulai atau berakhir, supaya jawaban lama tidak menghidupkan sesi lagi. */
let generation = 0;
/** Galat membaca SecureStore. `persist` menelannya, padahal pengguna harus bisa mencoba lagi. */
let hydrationError = null;

const signedOut = { status: 'signedOut', user: null, accessToken: null, refreshToken: null, restoreError: null };

/**
 * Jawaban /auth/refresh yang berarti sesi itu memang sudah tidak berlaku di server. Tanpa kode dari server BIONS (mis. 403
 * dari penyaring di depannya) itu gangguan, bukan penolakan.
 */
const isRefused = (error) => [400, 401, 403].includes(error?.status) && error.code !== 'UNKNOWN_ERROR';

/**
 * Akhiri sesi lama di server setelah HP keluar. Bila access token sudah kedaluwarsa, sesi lama di-refresh
 * dulu hanya untuk keperluan ini; token barunya tidak disimpan dan tidak menghidupkan sesi di HP.
 *
 * @param {{ accessToken: string|null, refreshToken: string|null|undefined, rotation: Promise<any>|null }} old
 * @returns {Promise<boolean>} true bila server pasti sudah mengakhirinya (atau tidak ada sesi lagi).
 */
async function revokeSession({ accessToken, refreshToken, rotation }) {
  // Refresh yang masih menunggu server memegang token terbaru; yang tersimpan sudah tidak berlaku.
  const rotated = await rotation?.catch(() => null);
  const token = rotated?.accessToken ?? accessToken;
  const renewal = rotated?.refreshToken ?? refreshToken;

  if (token) {
    try {
      await authService.logout(token);
      return true;
    } catch (error) {
      if (error.code === 'SESSION_ENDED') return true;
      if (error.status !== 401) return false;
    }
  }
  // undefined: token di HP tidak terbaca, jadi sesinya mungkin masih hidup di server.
  if (!renewal) return !token && refreshToken !== undefined;

  let fresh;
  try {
    fresh = await authService.refresh(renewal);
  } catch (error) {
    return isRefused(error);
  }
  try {
    await authService.logout(fresh.accessToken);
    return true;
  } catch (error) {
    return error.status === 401;
  }
}

export const useAuthStore = create(persist(immer((set, get) => {
  /**
   * Keluar di HP ini, langsung (tanpa menunggu jaringan). Jawaban milik sesi lama diabaikan sejak saat ini.
   * @returns {Promise<string|null|undefined>} Refresh token lama, yang sudah dihapus dari penyimpanan. undefined: tidak terbaca.
   */
  async function dropLocalSession(notice) {
    const { refreshToken } = get();
    // Belum pernah terbaca (mis. gagal saat app dibuka): dibaca sekali lagi, masuk antrean sebelum hapusnya.
    const saved =
      refreshToken === undefined
        ? refreshTokenStorage.getItem(STORAGE_KEY).then((kept) => kept.state.refreshToken, () => undefined)
        : refreshToken;
    generation += 1;
    refreshInFlight = null;
    // Penyimpanan HP yang gagal tidak boleh membatalkan keluar; sesinya tetap diakhiri di server.
    await set({ ...signedOut, notice }).catch(() => {});
    return saved;
  }

  async function endSession(notice = 'sessionExpired') {
    await dropLocalSession(notice);
  }

  /** Pengguna diambil dari jawaban masuk itu sendiri: GET /me di sini hanya mengulang isi yang sama. */
  async function startSession(tokens) {
    generation += 1;
    try {
      await set({ refreshToken: tokens.refreshToken });
    } catch (error) {
      set({ refreshToken: null });
      throw error;
    }
    set({ status: 'signedIn', user: tokens.user, accessToken: tokens.accessToken, notice: null, restoreError: null });
  }

  /** Lempar bila sesi yang memulai pekerjaan ini sudah berakhir. */
  function assertCurrent(startedAt) {
    if (startedAt !== generation) throw new ApiError({ status: 401, code: 'SESSION_EXPIRED' });
  }

  async function runRefresh() {
    const startedAt = generation;
    const { refreshToken } = get();
    if (!refreshToken) {
      await endSession();
      throw new ApiError({ status: 401, code: 'SESSION_EXPIRED' });
    }

    let tokens;
    const rotation = authService.refresh(refreshToken);
    rotationInFlight = rotation;
    try {
      tokens = await rotation;
    } catch (error) {
      // Ditolak server: sesi selesai. Jaringan/503: token disimpan untuk dicoba lagi. Bila ternyata hanya jawabannya yang
      // hilang, server menolak token lama itu dan mengakhiri sesinya; mengeluarkan pengguna lebih dulu tidak lebih aman.
      if (isRefused(error) && startedAt === generation) await endSession();
      throw error;
    } finally {
      if (rotationInFlight === rotation) rotationInFlight = null;
    }
    assertCurrent(startedAt);

    // Token baru disimpan dulu: yang lama sudah tidak boleh dipakai.
    await set({ refreshToken: tokens.refreshToken });
    assertCurrent(startedAt);
    set({ accessToken: tokens.accessToken });

    try {
      const user = await authService.getMe(tokens.accessToken);
      if (startedAt === generation) set({ user });
    } catch {
      // Profil lama tetap dipakai; restore() akan mencoba lagi bila masih kosong.
    }
    return tokens.accessToken;
  }

  function refreshOnce() {
    if (refreshInFlight) return refreshInFlight;
    const running = runRefresh().finally(() => {
      if (refreshInFlight === running) refreshInFlight = null;
    });
    refreshInFlight = running;
    return running;
  }

  configureSession({
    getAccessToken: () => get().accessToken,
    getEpoch: () => generation,
    // Bila request lain sudah mendapat token baru, pakai itu tanpa refresh lagi.
    refreshAccessToken: async (usedToken) => {
      const current = get().accessToken;
      return current && current !== usedToken ? current : refreshOnce();
    },
    endSession: () => endSession(),
  });

  return {
    /** @type {'checking'|'signedIn'|'signedOut'|'restoreFailed'} */
    status: 'checking',
    user: null,
    accessToken: null,
    /** undefined: belum dibaca dari SecureStore. null: tidak ada sesi. */
    refreshToken: undefined,
    /** Kunci di `texts` untuk pemberitahuan di layar Masuk, supaya ikut berganti bahasa. */
    notice: null,
    /** Galat saat memulihkan sesi; kalimatnya dibuat layar lewat errorMessage(). */
    restoreError: null,

    /** Saat app dibuka (guide §9.1): refresh token → refresh → GET /me. */
    async restore() {
      set({ status: 'checking', restoreError: null });
      try {
        await useAuthStore.persist.rehydrate();
        if (hydrationError) throw hydrationError;
        if (!get().refreshToken) {
          set(signedOut);
          return;
        }
        await refreshOnce();
        const user = get().user ?? (await authService.getMe());
        set({ status: 'signedIn', user });
      } catch (error) {
        if (get().status === 'signedOut') return;
        set({ status: 'restoreFailed', restoreError: error });
      }
    },

    /**
     * @returns {Promise<import('../services/authService').CodeRequired | null>}
     * Objek challenge bila perlu kode; null bila sudah masuk.
     */
    async login({ username, password, deviceLabel }, signal) {
      set({ notice: null });
      const deviceKey = await getOrCreateDeviceKey();
      const result = await authService.login({ username, password, deviceKey, deviceLabel }, signal).catch(async (error) => {
        if (error.code === 'DEVICE_REVOKED') await forgetDeviceKey();
        throw error;
      });
      if (result.status === 'CODE_REQUIRED') return result;
      await startSession(result);
      return null;
    },

    async verifyCode({ challengeId, code }, signal) {
      const deviceKey = await getOrCreateDeviceKey();
      await startSession(await authService.verifyCode({ challengeId, code, deviceKey }, signal));
    },

    /**
     * Keluar: HP ini keluar lebih dulu, baru sesi lamanya diakhiri di server. Bila server tidak bisa
     * memastikan, layar Masuk mengatakannya. Promise selesai setelah percobaan ke server selesai.
     */
    async logout() {
      const { accessToken } = get();
      const rotation = rotationInFlight;
      const dropped = dropLocalSession(null);
      const endedAt = generation;
      const refreshToken = await dropped;
      const isRevoked = await revokeSession({ accessToken, refreshToken, rotation });
      if (!isRevoked && endedAt === generation) set({ notice: 'logoutUnconfirmed' });
    },
  };
}), {
  name: STORAGE_KEY,
  storage: refreshTokenStorage,
  partialize: ({ refreshToken }) => ({ refreshToken }),
  skipHydration: true, // restore() yang membacanya
  onRehydrateStorage: () => (_state, error) => {
    hydrationError = error ?? null;
  },
}));
