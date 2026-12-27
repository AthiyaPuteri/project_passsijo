/**
 * Beberapa teks menjadi satu paragraf. Teks satu kalimat ditulis tanpa titik di ujungnya, jadi titiknya baru dipasang
 * saat teks lain menyusul. Sama dengan `sentences()` di web (frontend/src/i18n/translate.js).
 *
 * @param {...(string|null|undefined|false)} parts Yang kosong dilewati.
 * @returns {string}
 */
export function sentences(...parts) {
  const said = parts.filter(Boolean).map((text) => text.trim());
  return said.length < 2 ? said.join('') : said.map((text) => (/[.!?…]$/.test(text) ? text : `${text}.`)).join(' ');
}
