/**
 * Penyimpanan niat yang sedang dikirim (order, transfer): satu tempat per pengguna, supaya orang lain yang
 * masuk di HP yang sama tidak menimpa key yang hasilnya belum pasti. Disimpan di SecureStore (bukan
 * AsyncStorage: tidak ada dependensi baru). Isinya bukan rahasia.
 */
import * as SecureStore from 'expo-secure-store';
import { THIS_DEVICE_ONLY } from './secureStorage';

/**
 * @template {{ idempotencyKey: string, userId: number }} T
 * @param {object} options
 * @param {string} options.prefix Awalan key SecureStore; ID pengguna ditambahkan di belakangnya.
 * @param {string} options.legacyKey Key versi lama yang dipakai bersama semua pengguna. Hanya dibaca dan
 *   dihapus oleh pemiliknya, supaya niat yang tersimpan sebelum app diperbarui tidak hilang.
 * @param {(value: any) => boolean} options.isValid
 */
export function createPendingStorage({ prefix, legacyKey, isValid }) {
  const slot = (userId) => `${prefix}.${userId}`;

  /** @returns {Promise<T|null>} Isi satu key bila utuh dan milik pengguna ini. */
  async function read(key, userId) {
    const text = await SecureStore.getItemAsync(key);
    if (!text) return null;
    try {
      const value = JSON.parse(text);
      return value?.idempotencyKey && value.userId === userId && isValid(value) ? value : null;
    } catch {
      return null;
    }
  }

  return {
    /**
     * @param {number|null|undefined} userId
     * @returns {Promise<T|null>} Niat milik pengguna ini, atau null.
     */
    async load(userId) {
      if (userId == null) return null;
      return (await read(slot(userId), userId)) ?? read(legacyKey, userId);
    },

    /** @param {T} pending */
    async save(pending) {
      await SecureStore.setItemAsync(slot(pending.userId), JSON.stringify(pending), THIS_DEVICE_ONLY);
      if (await read(legacyKey, pending.userId)) await SecureStore.deleteItemAsync(legacyKey);
    },

    /**
     * Hapus niat ini saja. Niat lain (key berbeda) yang tersimpan sesudahnya tidak ikut terhapus oleh
     * jawaban yang datang terlambat.
     * @param {T} pending
     */
    async clear({ userId, idempotencyKey }) {
      for (const key of [slot(userId), legacyKey]) {
        const saved = await read(key, userId);
        if (saved?.idempotencyKey === idempotencyKey) await SecureStore.deleteItemAsync(key);
      }
    },
  };
}
