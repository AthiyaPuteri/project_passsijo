/**
 * Palet warna BIONS Mobile, terang dan gelap. Satu sumber: komponen tidak boleh memakai hex sendiri.
 *
 * Nama dan nilainya sama dengan token web (`frontend/src/styles/index.css`), supaya layar nasabah di HP dan di web
 * terlihat sebagai satu produk. tests/theme.test.mjs membandingkan keduanya dan memeriksa kontras kedua tema.
 * Nilai gelap memakai yang dipakai web, bukan usulan di panduan mobile v1.3 §5.2 (keduanya belum sama).
 *
 * Aturan pakai:
 * - Teks: `ink` utama, `ink2` pendukung, `ink3` keterangan. Di atas `action`, `sim`, `orange`: `onBright`.
 *   Di atas `tealDeep`: `onDeep`. Di atas isian `primary`/`gain`/`loss`/`ink`: `panel` (ikut berbalik).
 * - `tealDeep`, `action`, `sim`, `brandTeal`, dan `orange` tidak berubah di tema gelap, jadi jangan dipakai sebagai
 *   warna teks; untuk teks hijau pakai `primaryInk`.
 */
const light = {
  /** Aksi utama (satu per layar): mint, dengan teks `onBright`. */
  action: '#71DBD3',
  actionPressed: '#5CCFC5',
  actionDisabled: '#A7ECE8',
  /** Garis fokus, kotak centang, indikator pilihan. */
  primary: '#0B7A70',
  /** Teks dan ikon hijau. */
  primaryInk: '#0A6B62',
  primarySoft: '#E3F4F1',

  ink: '#18222E',
  ink2: '#4A5563',
  /** Juga garis isian dan tombol sekunder (kontras minimal 3:1). */
  ink3: '#5F6873',
  /** Latar layar. */
  bg: '#F3F5F7',
  /** Kartu, header, sheet. */
  panel: '#FFFFFF',
  line: '#D9DEE3',
  /** Jalur pilihan, isian nonaktif, skeleton. */
  disabled: '#E6E9EC',

  gain: '#1E7B4A',
  gainSoft: '#E4F4EA',
  loss: '#B42318',
  lossSoft: '#FCE8E8',
  warning: '#8A5A00',
  warningSoft: '#FFF3D6',
  /** Pita dan label SIMULASI. */
  sim: '#D6EC6A',
  proposal: '#7A4FD1',
  proposalSoft: '#F0EAFB',

  tealDeep: '#004B4C',
  /** Di atas `tealDeep`: teks pendukung, dan kapsul laba/rugi. */
  navInk: '#C7D7D8',
  navActive: '#1A5D5E',
  brandTeal: '#00A9AC',
  orange: '#F26522',
  orangeInk: '#B3420E',
  orangeSoft: '#FDEBDD',

  /** Tag kartu Beranda: INVEST, LEARN, CONNECT. */
  pillarInvest: '#D9F4F1',
  pillarLearn: '#FDEBDD',
  pillarConnect: '#E7E3FF',

  /** Panel judul per halaman (PageHero) dan kartu langkah di Beranda. */
  surfaceLime: '#EAEFB8',
  surfaceSky: '#C9E8E9',
  surfaceButter: '#F5EBAC',
  surfacePeach: '#F5DDCA',
  surfaceLavender: '#E3D7F1',
  surfaceBlush: '#FFEDEE',

  onBright: '#18222E',
  onDeep: '#FFFFFF',
  /** Lapisan gelap di belakang sheet, dan warna bayangan. */
  scrim: '#18222E',
};

const dark = {
  ...light,
  actionPressed: '#96E6E0',
  actionDisabled: '#24403F',
  primary: '#4FC7BC',
  primaryInk: '#6FD8CE',
  primarySoft: '#143A3B',

  ink: '#E8EDF2',
  ink2: '#B6C0CB',
  ink3: '#97A3AF',
  bg: '#0F161D',
  panel: '#18222E',
  line: '#2E3B49',
  disabled: '#263340',

  gain: '#5FCC8F',
  gainSoft: '#143323',
  loss: '#FF8F84',
  lossSoft: '#3E1C1C',
  warning: '#F0C35A',
  warningSoft: '#3A2E12',
  proposal: '#B9A0F5',
  proposalSoft: '#2B2342',

  orangeInk: '#FFA576',
  orangeSoft: '#3E2618',

  pillarInvest: '#163634',
  pillarLearn: '#3E2618',
  pillarConnect: '#29264A',

  surfaceLime: '#2A3215',
  surfaceSky: '#173436',
  surfaceButter: '#36321A',
  surfacePeach: '#3A2B20',
  surfaceLavender: '#2E2542',
  /** Web tidak mengubah warna ini (panelnya memakai gambar terang); di HP tanpa gambar, jadi perlu versi gelap. */
  surfaceBlush: '#3A2329',

  scrim: '#000000',
};

/** @typedef {typeof light} Colors */

/** @type {{ light: Colors, dark: Colors }} */
export const palettes = { light, dark };
