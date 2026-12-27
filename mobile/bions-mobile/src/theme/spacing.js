/**
 * Spacing, radius, dan ukuran sentuh. Kelipatan 4/8, margin layar 20 (guide §5.2).
 * Sumber nilai: variabel space/* dan radius/* di file v2.
 */
export const space = {
  s4: 4,
  s8: 8,
  s12: 12,
  s16: 16,
  s20: 20,
  s24: 24,
  s32: 32,
};

export const radius = {
  /** Label status (StatusBadge di web). */
  badge: 4,
  r8: 8,
  r12: 12,
  r16: 16,
  /** Lembar bawah. */
  r20: 20,
  /** Kartu. */
  card: 24,
  /** Panel judul halaman (PageHero). */
  hero: 36,
  /** Bentuk kapsul. */
  pill: 999,
};

/** Margin horizontal layar. */
export const screenMargin = 20;

/** Jarak kartu dan panel judul dari tepi layar. Isi kartu berpadding 20, sama dengan kartu di web. */
export const cardMargin = 12;

/**
 * Target sentuh minimum untuk semua elemen yang bisa ditekan (keputusan 9A).
 * Yang diperbesar hanya area tekan, bukan gambar ikon.
 */
export const minTouchSize = 48;

/** Tombol asisten yang mengambang di kelima tab, dan jarak bawah isi tab supaya baris terakhir tidak tertutup olehnya. */
export const assistantButtonSize = 56;
export const assistantClearance = assistantButtonSize + space.s32;

/** Tinggi kotak isian sesuai file v2. */
export const inputHeight = 52;

/** Tinggi header layar (frame A2). */
export const headerHeight = 52;

/** Kotak kode verifikasi: lebar 48, tinggi 56 (frame A2). */
export const codeBoxHeight = 56;

/**
 * Baris "label — nilai" saat pengguna memilih teks besar (layoutScale > 1.1): bila keduanya tidak muat sebaris, nilai
 * turun ke baris berikutnya, rata kanan. Tanpa ini label terjepit sampai katanya terpotong di tengah.
 * Pakai sebagai PENGGANTI gaya label dan nilai, bukan ditumpuk: di ponsel `flex: 1` mengalahkan `flexBasis: 'auto'`.
 */
export const largeTextRow = {
  row: { flexWrap: 'wrap', justifyContent: 'flex-end', rowGap: 0 },
  label: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
  value: { flexShrink: 1, maxWidth: '100%' },
};
