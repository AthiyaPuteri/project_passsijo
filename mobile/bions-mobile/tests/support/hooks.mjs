/**
 * Loader Node untuk tes unit tanpa dependensi tambahan (Tahap 21).
 * - Modul native Expo diganti stub kecil (SecureStore di memori, crypto dari node:crypto, file/sharing palsu).
 * - Impor relatif tanpa ekstensi (gaya Metro) diberi ".js".
 * - File di src/ dibaca sebagai ES module walau package.json tidak memakai "type": "module".
 * Hanya modul non-UI (services, utils, store) yang dites; komponen JSX tidak dimuat di sini.
 */
const STUBS = {
  'expo-secure-store': './stub-secure-store.mjs',
  'expo-crypto': './stub-expo-crypto.mjs',
  'expo-file-system': './stub-expo-file-system.mjs',
  'expo-sharing': './stub-expo-sharing.mjs',
  'expo-notifications': './stub-expo-notifications.mjs',
};

export async function resolve(specifier, context, next) {
  if (STUBS[specifier]) return { url: new URL(STUBS[specifier], import.meta.url).href, shortCircuit: true };
  if (specifier.startsWith('.') && context.parentURL?.includes('/src/') && !/\.[cm]?js$/.test(specifier)) {
    return next(`${specifier}.js`, context);
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (url.startsWith('file:') && url.includes('/src/') && url.endsWith('.js')) {
    return next(url, { ...context, format: 'module' });
  }
  return next(url, context);
}
