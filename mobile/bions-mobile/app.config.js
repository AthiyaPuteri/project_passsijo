/**
 * app.json, ditambah dua hal yang bergantung pada build-nya. Dibaca oleh setiap jenis build: EAS, `npx expo export`, dan
 * `gradlew assembleRelease` di komputer sendiri.
 *
 * 1. APP_VARIANT (dari eas.json) memberi nama dan package lain, supaya app uji, app Firebase, dan app akhir bisa terpasang
 *    bersama dan tidak tertukar. Tanpa APP_VARIANT dipakai identitas di app.json, juga untuk Expo Go.
 * 2. App yang dibangun berhenti di sini bila backend-nya salah diatur. Mode dev (`npx expo start`) tidak diperiksa, dan
 *    `eas build` baru memeriksanya di server EAS: di komputer sendiri ia membaca file ini sebelum punya alamat dari expo.dev.
 */
const VARIANTS = {
  development: { name: 'BIONS Dev', suffix: '.dev' },
  test: { name: 'BIONS Test', suffix: '.test' },
  firebase: { name: 'BIONS Firebase', suffix: '.firebase' },
};

/** Nilainya tidak ikut ditulis di pesan: alamat bisa memuat sandi. */
function checkBackend(backend = '', address = '') {
  if (!['', 'api', 'firebase'].includes(backend)) {
    throw new Error('Build dihentikan: EXPO_PUBLIC_BACKEND harus "api" atau "firebase".');
  }
  if (backend === 'firebase') return;
  const base = address.replace(/\/+$/, ''); // sama dengan apiClient.js
  if (!base.startsWith('https://') || !URL.canParse(base) || new URL(base).origin !== base) {
    throw new Error(
      'Build dihentikan: EXPO_PUBLIC_API_BASE_URL harus alamat https:// saja, huruf kecil dan tanpa /api/v1. ' +
        'Contoh: https://api.contoh.com atau https://localhost:8443. Lihat docs/BUILD.md.',
    );
  }
}

module.exports = ({ config }) => {
  const { APP_VARIANT, NODE_ENV, EXPO_PUBLIC_BACKEND, EXPO_PUBLIC_API_BASE_URL } = process.env;
  if (APP_VARIANT && !Object.hasOwn(VARIANTS, APP_VARIANT)) {
    throw new Error(`Build dihentikan: APP_VARIANT harus salah satu dari ${Object.keys(VARIANTS).join(', ')}.`);
  }
  // Expo mengisi NODE_ENV=production untuk build rilis. Di server EAS juga untuk profil development, yang memuat JS dari Metro.
  if (NODE_ENV === 'production' && APP_VARIANT !== 'development') checkBackend(EXPO_PUBLIC_BACKEND, EXPO_PUBLIC_API_BASE_URL);
  const variant = VARIANTS[APP_VARIANT];
  if (!variant) return config;
  return {
    ...config,
    name: variant.name,
    android: { ...config.android, package: config.android.package + variant.suffix },
  };
};
