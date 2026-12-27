/**
 * Penyimpanan untuk store Zustand (middleware `persist`), semuanya di SecureStore (guide §8.3 dan §9.3). Access token tidak
 * pernah disimpan. Rahasia hanya bisa dibaca saat HP tidak terkunci dan tidak ikut pindah ke HP lain lewat cadangan.
 */
import * as SecureStore from 'expo-secure-store';
import { createJSONStorage } from 'zustand/middleware';
import { createDeviceKey } from '../utils/deviceKey';

export const THIS_DEVICE_ONLY = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const DEVICE_KEY = 'bions.deviceKey';

let queue = Promise.resolve();
/** Berurutan, supaya simpan yang terlambat tidak menimpa hapus saat keluar. */
function inOrder(operation) {
  const result = queue.then(operation);
  queue = result.catch(() => {});
  return result;
}

/**
 * Refresh token milik useAuthStore, disimpan apa adanya (bukan JSON), jadi token dari versi app sebelumnya tetap terbaca.
 * `undefined` berarti belum pernah dibaca: yang tersimpan dibiarkan. `null` berarti keluar: dihapus.
 */
export const refreshTokenStorage = {
  getItem: (name) => inOrder(async () => ({ state: { refreshToken: await SecureStore.getItemAsync(name) } })),
  setItem: (name, { state: { refreshToken } }) =>
    inOrder(async () => {
      if (refreshToken === undefined) return;
      if (refreshToken) await SecureStore.setItemAsync(name, refreshToken, THIS_DEVICE_ONLY);
      // Bila tidak bisa dihapus, ditimpa kosong: sesi yang sudah keluar tidak boleh hidup lagi saat app dibuka.
      else await SecureStore.deleteItemAsync(name).catch(() => SecureStore.setItemAsync(name, '', THIS_DEVICE_ONLY));
    }),
  removeItem: (name) => inOrder(() => SecureStore.deleteItemAsync(name)),
};

/**
 * Pilihan tampilan di HP ini, bukan data pribadi. Dibaca langsung (sinkron), supaya layar pertama tidak sempat tampil dengan
 * tema atau bahasa lain. Gagal menyimpan tidak mengganggu: hanya kembali ke bawaan saat app dibuka lagi. Pilihan dari versi
 * app sebelumnya (tanpa bungkus `state`) tetap terbaca.
 */
export const displayStorage = createJSONStorage(() => ({
  getItem: (name) => {
    const text = SecureStore.getItem(name);
    const saved = text && JSON.parse(text);
    if (!saved || saved.state) return text;
    return JSON.stringify({ state: saved === true ? { prefs: { compactRows: true } } : saved, version: 0 });
  },
  setItem: (name, value) => SecureStore.setItemAsync(name, value).catch(() => {}),
  removeItem: (name) => SecureStore.deleteItemAsync(name),
}));

/** Dibuat sekali lalu dipakai terus. Tidak dihapus saat logout (guide §9.4), jadi tidak ikut store mana pun. */
export async function getOrCreateDeviceKey() {
  const saved = await SecureStore.getItemAsync(DEVICE_KEY);
  if (saved) return saved;
  const created = await createDeviceKey();
  await SecureStore.setItemAsync(DEVICE_KEY, created, THIS_DEVICE_ONLY);
  return created;
}

/** Hanya saat server menolak HP ini karena sudah dihapus: percobaan berikutnya memakai key baru dan meminta kode, seperti di web. */
export const forgetDeviceKey = () => SecureStore.deleteItemAsync(DEVICE_KEY).catch(() => {});
