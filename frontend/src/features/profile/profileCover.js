/**
 * The cover picture of a profile: one of the app's own illustrations, which the customer can choose (`coverCode`). Without a choice it comes from the HANDLE: the same handle gives the same cover in the
 * profile card, on my profile page and on the public page, for every viewer. A new handle can then mean another cover.
 */
export const COVERS = Object.freeze([
  { name: 'portofolio', file: 'portofolio-hero.webp', width: 1360, height: 595, surface: 'bg-surface-butter' },
  { name: 'beranda', file: 'beranda-hero.webp', width: 1360, height: 600, surface: 'bg-surface-lime' },
  { name: 'pasar', file: 'pasar-hero.webp', width: 1360, height: 595, surface: 'bg-surface-sky' },
  { name: 'order', file: 'daftar-order.webp', width: 1360, height: 595, surface: 'bg-surface-peach' },
]);

/** @param {string} handle @param {string | null} [coverCode] the customer's choice */
export function coverOf(handle, coverCode = null) {
  const chosen = COVERS.find(({ name }) => name === coverCode);
  if (chosen) return chosen;
  let sum = 0;
  for (const character of handle) sum = (sum * 31 + character.charCodeAt(0)) % 65_521;
  return COVERS[sum % COVERS.length];
}
