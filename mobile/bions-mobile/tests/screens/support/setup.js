/**
 * Dijalankan sebelum setiap berkas tes layar. App memakai backend BIONS dengan alamat palsu, dan `fetch` selalu diganti
 * oleh tesnya, jadi tidak ada permintaan yang keluar dari komputer ini.
 */
process.env.EXPO_PUBLIC_API_BASE_URL = 'https://api.contoh.test';
process.env.EXPO_PUBLIC_BACKEND = 'api';

/** SecureStore di memori: isinya hilang setelah satu berkas tes selesai. */
jest.mock('expo-secure-store', () => {
  const kept = new Map();
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'THIS_DEVICE',
    getItem: (key) => kept.get(key) ?? null,
    getItemAsync: async (key) => kept.get(key) ?? null,
    setItemAsync: async (key, value) => void kept.set(key, value),
    deleteItemAsync: async (key) => void kept.delete(key),
  };
});

jest.mock('expo-crypto', () => ({
  randomUUID: () => require('node:crypto').randomUUID(),
  getRandomBytesAsync: async (size) => new Uint8Array(require('node:crypto').randomBytes(size)),
}));

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { configure: () => {}, addEventListener: () => () => {} },
}));

// Gesture handler memintanya saat dimuat; bagian bawaan (native) itu tidak ada di sini.
jest.mock('react-native-worklets', () => ({ ...jest.requireActual('react-native-worklets'), getUIRuntimeHolder: undefined }));
