/** Number format of the market screens: Indonesian digit grouping ("12.480"). Money and percent have their own formatters (utils/money.js, utils/priceChange.js). */
export const NUMBER_ID = new Intl.NumberFormat('id-ID');

/**
 * An age in seconds, in words: "45 detik", "5 menit", "3 jam" (whole units, rounded down). `null` for a value that is not a whole number of seconds from 0.
 * It says how old a quote was WHEN THE SERVER READ IT (the contract's `ageSeconds`), not how old it is now.
 */
export function formatAge(seconds) {
  if (!Number.isSafeInteger(seconds) || seconds < 0) return null;
  if (seconds < 60) return `${seconds} detik`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} menit`;
  return `${Math.floor(seconds / 3600)} jam`;
}
