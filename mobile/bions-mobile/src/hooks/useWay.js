import { useState } from 'react';

/**
 * Arah pindah di antara urutan (pertanyaan, tab): maju masuk dari kanan, mundur dari kiri.
 * @param {number} index
 * @returns {'next'|'prev'|null} null selama belum pernah pindah.
 */
export function useWay(index) {
  const [seen, setSeen] = useState({ index, way: null });
  if (seen.index !== index) setSeen({ index, way: index > seen.index ? 'next' : 'prev' });
  return seen.way;
}
