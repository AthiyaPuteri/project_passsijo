/** Pengganti expo-secure-store di tes: penyimpanan di memori. `fails` berisi nama fungsi yang harus gagal. */
export const store = new Map();
export const options = new Map();
export const fails = new Set();
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 'THIS_DEVICE';
const check = (name) => {
  if (fails.has(name)) throw new Error(`SecureStore ${name}`);
};
export const getItem = (key) => store.get(key) ?? null;
export const getItemAsync = async (key) => {
  check('getItemAsync');
  return getItem(key);
};
export const setItemAsync = async (key, value, option) => {
  check('setItemAsync');
  store.set(key, value);
  options.set(key, option);
};
export const deleteItemAsync = async (key) => {
  check('deleteItemAsync');
  store.delete(key);
};
