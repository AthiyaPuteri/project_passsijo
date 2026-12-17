# Batch 3 — Design token, atom, dan molekul

**Status:** DONE / APPROVED (14 Des 2026). Implementasi (Fase 3) dan perbaikan hasil review (Fase 4) selesai.
**Acuan:** `design-reference/design-notes/design-system.md` (spesifikasi lengkap), Batch Plan §Batch 3, FE guide §5.

## 1. Tujuan
Menyediakan token desain dan komponen dasar yang mengikuti prototype FigCraft, dipakai semua halaman berikutnya.

## 2. Keputusan yang berlaku
| Topik | Keputusan |
|---|---|
| Warna | Token FigCraft (aksi `#71DBD3`, fokus `#0B7A70`, simulasi `#D6EC6A`). Teal `#006885` tidak dipakai. |
| Format uang | `Rp10.492.500,00`, tanpa spasi. Format simpan/hitung tetap string kanonik. |
| Format waktu | `14.06 WIB`, Asia/Jakarta. |
| Tanda minus | U+2212 (`−`) pada tampilan; utilitas tetap ASCII. |
| SimulationBanner | Wording prototype. Tidak ada varian "Akun asli". |
| ModeSwitch | Ditampilkan. "Akun asli (segera hadir)" disabled, tanpa fungsi. |
| MockDataBadge | Komponen terpisah untuk data contoh. Bukan SimulationBanner, bukan ModeSwitch. |
| State input | Invalid, disabled, readOnly mengikuti turunan token di design-system.md §5.2. |
| Bayangan kartu | Sangat tipis (`0 1px 3px` 6%); bila screenshot tampak datar, screenshot yang diutamakan. |
| Ilustrasi | WebP berkanal alfa untuk raster, salinan bertahap per batch halaman; PNG asli di FigCraft tetap. Ikon/logo SVG tidak dikonversi. |
| Ikon | Komponen `Icon` sendiri dari SVG asli FigCraft, tanpa library ikon. |
| Responsif | Prinsip FE guide; uji 375, 768, 1280, 1440 px. |

## 3. Cakupan
Lihat Batch Plan §Batch 3. Di luar cakupan: halaman, layout/navigasi, konversi ilustrasi, `PriceChange`, `Notice`, HTTP, mock data.

## 4. Daftar pekerjaan Fase 3
- [x] Token `@theme` dan CSS dasar
- [x] Penyesuaian `money.js` (`formatIDR` tanpa spasi, opsi `symbol`/`signed`) dan `dates.js` (titik, `formatTime`) beserta tes
- [x] `Icon`, `Spinner`, `Button`, `StatusBadge`
- [x] `TextInput`, `FormField`, `SearchBar`
- [x] `MoneyText`, `Timestamp`, `QuoteSummary`
- [x] `SimulationBanner`, `ModeSwitch`, `MockDataBadge`
- [x] Tes komponen (perilaku dan aksesibilitas)
- [x] Pemeriksaan visual dan responsif di browser (lihat §7)
- [x] Lint, test, build
- [x] Dokumen ini dan indeks batch

## 5. File yang dibuat atau diubah

**Baru**
| File | Fungsi |
|---|---|
| `src/components/atoms/Icon.jsx` | Ikon SVG asli FigCraft (mask di atas `currentColor`) |
| `src/components/atoms/Spinner.jsx` | Indikator proses |
| `src/components/atoms/Button.jsx` | Tombol primary, secondary, link; loading dan disabled |
| `src/components/atoms/StatusBadge.jsx` | Label status 7 nada |
| `src/components/atoms/TextInput.jsx` | Input teks (normal, invalid, readOnly, disabled) |
| `src/components/molecules/FormField.jsx` | Label, petunjuk, galat, penghubung aksesibilitas |
| `src/components/molecules/SearchBar.jsx` | Kolom pencarian |
| `src/components/atoms/MoneyText.jsx` | Tampilan uang dari string kanonik |
| `src/components/atoms/Timestamp.jsx` | Tampilan waktu WIB dan tanggal bisnis |
| `src/components/molecules/QuoteSummary.jsx` | Kartu ringkasan kutipan |
| `src/components/organisms/SimulationBanner.jsx` | Pemberitahuan simulasi (varian app dan public) |
| `src/components/molecules/ModeSwitch.jsx` | Mode akun; "Akun asli (segera hadir)" nonaktif |
| `src/components/atoms/MockDataBadge.jsx` | Penanda data contoh |
| `src/components/{atoms,molecules,organisms}/index.js`, `src/components/index.js`, `index.test.js` | Barrel per tingkat Atomic Design dan tes ekspor |
| `src/components/**/*.test.jsx` (13 file) | Tes komponen, di samping komponennya |
| `src/app/layouts/` | Folder kosong untuk layout (diisi Batch 7) |
| `src/utils/cx.js` (+ test) | Penggabung nama kelas |
| `src/components/warn.js` (+ test) | Satu peringatan dev untuk opsi tak dikenal (Fase 4) |
| `src/components/atoms/icons.js` | Daftar nama ikon ke berkas SVG, dan `iconUrl` (Fase 4) |
| `src/components/atoms/direction.js` (+ test) | Warna arah naik/turun bersama MoneyText dan QuoteSummary (Fase 4) |
| `src/styles/tokens.test.js` | Tes kontras dan asal token langsung dari `index.css` (Fase 4) |
| `public/assets/icons/icon-search.svg`, `icon-info.svg` | Salinan tak berubah dari FigCraft |

**Diubah**
| File | Alasan |
|---|---|
| `src/styles/index.css` | Token `@theme`, gaya dasar, utilitas `focus-ring` |
| `src/utils/money.js` + test | `formatIDR`: `Rp10.492.500,00` (tanpa spasi), opsi `symbol` dan `signed` |
| `src/utils/dates.js` + test | Titik pemisah (`14.06 WIB`), `formatTime` baru |
| `src/components/.gitkeep` | Dihapus karena folder sudah berisi file |

`package.json` tidak diubah: tidak ada dependensi baru.

## 6. Cara memakai
```jsx
import { MoneyText } from './components/MoneyText.jsx';
import { FormField } from './components/FormField.jsx';
import { TextInput } from './components/TextInput.jsx';

<MoneyText value="10492500.00" size="display" />            {/* Rp10.492.500,00 */}
<MoneyText value="492500.00" signed tone="auto" />          {/* ▲ +Rp492.500,00 */}
<MoneyText value={null} />                                  {/* Belum tersedia */}

<FormField label="Email" error={error} required>
  {(control) => <TextInput {...control} value={email} onChange={onChange} />}
</FormField>
```
Props lengkap tiap komponen ada di JSDoc di berkas masing-masing dan di design-system.md §5.

## 7. Hasil quality gate (dijalankan 14 Des 2026)
| Perintah | Hasil |
|---|---|
| `npm run lint` | Lolos |
| `npm run test:run` | Lolos: 24 file, 403 test (193 komponen, 173 utilitas, 36 token, 1 smoke). Hasil Fase 3 sebelum perbaikan: 21 file, 313 test. |
| `npm run build` | Lolos (CSS 18,4 kB, gzip 4,7 kB; JS tidak berubah karena komponen belum diimpor aplikasi) |
| TypeScript | Tidak ada (proyek JavaScript; tidak ada script `typecheck`). Tidak ada file `.ts`/`.tsx`. |

**Verifikasi di browser** (Chrome headless, halaman uji sementara yang sudah dihapus): semua komponen dirender di 375 px (iframe selebar 375, tanpa scroll horizontal), 768 px, dan 1440 px; tidak ada error atau peringatan di console aplikasi. Verifikasi visual dilakukan terhadap screenshot FigCraft secara manual oleh pengembang, bukan perbandingan piksel otomatis. Pengujian di perangkat nyata, pembaca layar, dan zoom teks 1,5× belum dilakukan.

## 8. Keputusan implementasi dan asumsi
- **Icon memakai mask, bukan inline path.** Spesifikasi §5.12 awalnya menyalin data path ke `icons.js`. Instruksi Fase 3 meminta aset disalin ke `public/assets/`. Keduanya dipertemukan dengan memakai berkas SVG asli sebagai CSS mask di atas `currentColor`: SVG tidak diubah, tidak ada duplikasi path, dan warna mengikuti teks. Tes memeriksa berkas aset ada.
- **FormField** memberikan objek yang bisa langsung di-spread ke TextInput (`id`, `aria-describedby`, `invalid`, `required`).
- **ModeSwitch:** segmen "Simulasi" berupa `<span aria-current>` (bukan tombol yang tidak berbuat apa-apa); hanya "Akun asli" yang berupa tombol dan nonaktif.
- **MockDataBadge** default: tampil bila `VITE_API_MODE === 'mock'`. Batch 4 mengganti pembacaan env ini dengan modul config.
- **QuoteSummary** berpindah ke tata letak satu baris di 1024 px (`lg`), bukan 768 px, karena di 768 px isinya terlalu sempit.
- **Invalid + fokus pada TextInput:** tepi merah 2 px ditambah cincin fokus 3 px agar fokus tetap terlihat.
- Tebal tepi default 1 px dan ukuran avatar 56 px diasumsikan; state input invalid/disabled/readOnly diturunkan dari token (disetujui).
- Huruf avatar QuoteSummary mengambil bagian terakhir kode sintetis (`DEMO-A` → `A`) agar sesuai prototype.

## 9. Fase 4: perbaikan hasil review (14 Des 2026)

Dasar: laporan Final Review Batch 3 dan persetujuan pengguna atas temuan Major dan Minor.

| No. | Temuan | Perbaikan |
|---|---|---|
| 1 | QuoteSummary: nama simbol 15 px | `text-section font-bold` (23/32), sesuai FigCraft |
| 2 | QuoteSummary: caption hanya jam | Jam saja bila hari yang sama di Jakarta, tanggal dan jam bila hari lain. Prop baru opsional `now`. |
| 3 | TextInput readOnly: kontras border 1,24:1 | Border `ink-3` (5,65:1), dibedakan dari normal oleh isi abu |
| 4 | Icon di mode kontras tinggi | `forced-color-adjust: none`, terverifikasi di Chrome (hilang tanpa, terlihat dengan) |
| 5 | Visual: padding, warna caption, bayangan, alignment | Padding 32/24 dan tinggi kartu 118 (sama dengan FigCraft), caption `ink-3`, tanpa bayangan, perubahan dan caption satu baris, ukuran baru `label` di MoneyText |
| 6 | Kualitas kode | Duplikasi arah dihapus (`moneyDirection`, `direction.js`), utilitas fokus bersama, token `rounded-badge` dan `text-display-sm`, `min-h-6`, peringatan seragam (`warn.js`) |
| 7 | FormField: `required` | `aria-required` + "(wajib)", tanpa atribut native `required` |
| 8 | Tes | Lihat di bawah |
| 9 | Dokumen | Dokumen ini, Batch 2, dan design-system.md |

### Perubahan kontrak props
- `QuoteSummary`: **prop baru opsional `now`** (string UTC atau `Date`; default waktu render pertama). Perilaku `asOf` berubah: bukan lagi selalu jam saja. Tidak ada pemanggil lain yang terdampak.
- `FormField`: objek yang diberikan ke fungsi `children` berubah dari `{ id, aria-describedby, invalid, required }` menjadi `{ id, aria-describedby, aria-required, invalid }`. Pemanggil yang men-spread objek ke `TextInput` tidak perlu berubah. Belum ada pemanggil di aplikasi.
- `MoneyText`: nilai `size` baru `label`.
- `atoms/icons.js` baru (`ICON_FILES`, `iconUrl`); `Icon` memakainya. Komponen `Icon` tidak berubah kontraknya.
- Callback `TextInput.onChange(event)` dan `SearchBar.onValueChange(value)` **dipertahankan**; aturannya kini tertulis di design-system.md §5 (elemen pembungkus kontrol native meneruskan handler native; widget komposit memberi callback semantik).
- Utilitas Batch 2 bertambah dua fungsi murni (lihat dokumen Batch 2); perilaku yang sudah ada tidak berubah.

### Perbaikan tes
- Tes submit Button kini punya kontrol positif (tombol normal mengirim form) dan juga menguji Enter di kolom.
- `tab()` sebelum render pada tes ModeSwitch dihapus; tes fokus memeriksa bahwa Tab tidak berhenti di kontrol nonaktif.
- Asersi class-lock yang tidak bermakna dihapus (ukuran MoneyText, `whitespace-nowrap`, `flex-wrap`, `motion-reduce`, `border-dashed`, `bg-disabled`, `h-12`). Yang dipertahankan memang satu-satunya penjaga otomatis untuk target sentuh 44 px dan batas border readOnly, dan diberi komentar.
- Baru: tes pemetaan ikon ke berkas (termasuk nama seperti `constructor`), tes kontras token dari `index.css`, tes caption hari ini dan hari lain (termasuk batas tengah malam WIB dan `now` bertipe `Date`), tes `aria-required` tanpa validasi native, tes `moneyDirection`, `isSameJakartaDay`, `directionToneClass`, dan `warnUnknownOption`.
- **Mutation check:** 7 kerusakan sengaja pada kode (caption selalu jam, hari UTC, `required` native, berkas ikon tertukar, tombol loading tidak diblokir, border readOnly dilemahkan, token `ink-3` diterangkan) masing-masing membuat tes gagal; kode dikembalikan dan seluruh suite hijau lagi.

### Verifikasi visual (Chrome headless, halaman uji sementara yang sudah dihapus)
Diukur lewat `getComputedStyle` di browser pada 1440 px, dibandingkan dengan angka di berkas FigCraft:

| Elemen | FigCraft | Terukur |
|---|---|---|
| Nama simbol | Bold 23, `#18222E` | 23 px / 32, 700, `rgb(24,34,46)` |
| Avatar | 56, radius 12, `#004B4C` | 56, 12, `rgb(0,75,76)` |
| Tinggi header kutipan | 118 | 118 |
| Padding kartu | 32 horizontal | 32 (atas 24) |
| Bayangan kartu | datar | `none` |
| Caption | 12, `#5F6873` | 12 px, `rgb(95,104,115)` |
| Tombol primary | 44, radius 999, `#71DBD3` | 44, 999, `rgb(113,219,211)` |
| Input | 48, radius 12 | 48, 12 |
| Badge | 24, radius 4 | 24, 4 |
| Banner | 36, `#D6EC6A` | 36, `rgb(214,236,106)` |
| Harga Display | 37 | 37 |
| Border readOnly / normal / disabled | (readOnly tanpa tepi di FigCraft) | `#5F6873` / `#5F6873` / `#D9DEE3` |
| Font | Verdana | Verdana, Geneva, sans-serif |

Lebar yang dirender dan diukur (scroll horizontal): 375, 640 (setara zoom 200% dari 1280), 768, 853 (setara zoom 150% dari 1280), 1024, 1280, dan 1440 px: **tidak ada overflow horizontal**. Screenshot yang saya lihat langsung: 1440 dan 375 px (serta mode forced-colors). Screenshot 768 dan 1280 px juga diambil, tetapi untuk dua lebar itu yang diperiksa adalah ukuran terukur (overflow dan tinggi kartu), bukan tampilan visual. Console dicek pada satu run 1440 px (sebelum perubahan terakhir yang hanya menambah kelas ukuran `label`): tidak ada error atau peringatan aplikasi, hanya catatan Chrome tentang kolom sandi di luar `<form>` pada halaman uji.
- Forced-colors: diverifikasi di Chrome dengan `--force-high-contrast` (forced-colors aktif); lihat butir 4.

**Belum dapat diverifikasi:** pembaca layar (tidak tersedia), perangkat sentuh nyata, zoom teks-saja (ukuran teks memakai piksel, jadi yang berlaku adalah zoom halaman, yang diuji lewat lebar 640 dan 853), dan perbandingan piksel otomatis dengan FigCraft.

### Sisa catatan
- Pada lebar 320 px dengan scrollbar klasik 15 px (area 305 px), nominal `display` terpanjang melebihi lebar sekitar 6 px. Di perangkat dengan scrollbar overlay (area 320 px) muat. Persyaratan FE guide adalah 375/768/1280, jadi tidak diubah; usulan bila ingin menutup: ukuran `display` lebih kecil di bawah 360 px.
- `FormField` melempar galat jika `children` bukan fungsi (kontraknya fungsi). Pesan galat yang lebih ramah adalah saran, bukan bagian perbaikan ini.
- Ditunda sesuai instruksi: `PriceChange`, pemformat persen, dan komponen halaman.
