/**
 * Pure rules of the watchlist screens (Batch 17b). No React, no network, no store.
 *
 * The contract lets a user have up to 10 lists (OpenAPI Watchlists); FigCraft "Kelola pantauan" draws one. Nothing here merges lists: every list is its own card on the page, and the
 * Pantauan STRIP (usePantauan) is the one place that shows the instruments of all lists together, each once. Where one list has to be chosen (the button on Detail saham), the rule is
 * `pickTargetList`: the list named "Pantauan Utama" when there is one, otherwise the OLDEST list (the contract answers oldest first), and the screen says which list it used.
 */
export const DEFAULT_LIST_NAME = 'Pantauan Utama';

/** @param {{ watchlistId: number, name: string, items: { instrumentId: number }[] }[]} lists */
export function pickTargetList(lists) {
  if (!Array.isArray(lists) || lists.length === 0) return null;
  return lists.find((list) => list.name === DEFAULT_LIST_NAME) ?? lists[0];
}

/** The lists that hold an instrument. */
export function listsContaining(lists, instrumentId) {
  return (lists ?? []).filter((list) => list.items.some((item) => item.instrumentId === instrumentId));
}

/**
 * What the button on Detail saham does for an instrument, from the lists that were READ:
 *   'add'     it is on no list: add it (to the target list, or to a new "Pantauan Utama" when there is none)
 *   'remove'  it is on exactly one list: remove it from that list
 *   'manage'  it is on several lists: removing it would be several writes, so the button goes to the page where each list is its own card
 */
export function toggleModeOf(lists, instrumentId) {
  const holders = listsContaining(lists, instrumentId);
  if (holders.length === 0) return { mode: 'add', holder: null };
  if (holders.length === 1) return { mode: 'remove', holder: holders[0] };
  return { mode: 'manage', holder: null };
}

/** Words for a failed write. A string, never the server's own text. `kind`: 'create' | 'add' | 'remove'. */
export function describeWriteError(error, kind) {
  const status = error?.status ?? null;
  const code = error?.code ?? '';
  if (code === 'WATCHLIST_FULL') return 'Daftar ini sudah penuh. Hapus saham lain dari daftar lebih dulu.';
  if (code === 'WATCHLIST_NAME_TAKEN') return 'Nama daftar itu sudah dipakai.';
  if (code === 'WATCHLIST_LIMIT_REACHED') return 'Jumlah daftar pantauan sudah mencapai batas.';
  if (code === 'WATCHLIST_NOT_FOUND') return 'Daftar tidak ditemukan. Muat ulang halaman untuk melihat daftar terbaru.';
  if (code === 'INSTRUMENT_NOT_FOUND') return 'Saham ini tidak ditemukan di pasar simulasi.';
  if (code === 'TOKEN_EXPIRED') return 'Sesi Anda baru saja kedaluwarsa dan perubahan belum disimpan. Sesi sedang diperbarui; ulangi tindakan Anda.';
  if (code === 'INVALID_RESPONSE') return 'Jawaban server tidak dapat dibaca.';
  if (status === 429) return 'Terlalu banyak permintaan. Coba lagi sebentar lagi.';
  if (status === 401 || status === 403) return 'Perubahan tidak diizinkan untuk sesi ini.';
  if (status === 404) return 'Daftar atau saham tidak ditemukan.';
  if (kind === 'remove') return 'Saham belum dapat dihapus. Coba lagi.';
  if (kind === 'create') return 'Daftar belum dapat dibuat. Coba lagi.';
  return 'Saham belum dapat ditambahkan. Coba lagi.';
}

/** Whether a read-back of the lists proves what a write that was not answered did: 'present', 'absent' or 'unknown' (no read-back). */
export function membershipIn(lists, watchlistId, instrumentId) {
  if (!Array.isArray(lists)) return 'unknown';
  const list = lists.find((entry) => entry.watchlistId === watchlistId);
  if (!list) return 'absent';
  return list.items.some((item) => item.instrumentId === instrumentId) ? 'present' : 'absent';
}
