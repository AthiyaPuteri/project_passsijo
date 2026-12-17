# BIONS Frontend — Spesifikasi Design System (Batch 3, Fase 2)

**Status:** Spesifikasi disetujui dan **sudah diimplementasikan di Batch 3 (Fase 3)**. Catatan "Implementasi" di bagian terkait mencatat penyimpangan kecil dari spesifikasi awal beserta alasannya. Dokumen batch: `docs/batches/batch-03-design-system.md`.
**Tanggal:** 14 Des 2026
**Sumber utama:** `BIONS Website Redesign.figcraft` (dibaca langsung dari `document.json`, hanya baca) dan screenshot di `Figcraft\png\`.
**Sumber teknis:** `docs/BIONS-Frontend-Developer-Guide.md` (v1.3-JS), `BIONS-Frontend-Batch-Plan.md`, utilitas Batch 2 (`src/utils/`).

Legenda keandalan:
- **[F]** dibaca dari file desain (token, style, properti komponen).
- **[S]** dibaca dari screenshot, bukan dari properti file.
- **[D]** diturunkan dari token yang ada untuk state yang tidak digambar di desain.
- **[?]** tidak ditemukan di sumber, perlu konfirmasi.

> **Lokasi dokumen.** Di folder FigCraft sudah ada berkas dengan nama yang sama (`Figcraft\design-reference\design-notes\design-system.md`, analisis sebelumnya). Karena folder FigCraft dinyatakan read-only, dokumen ini ditulis di dalam repo FE-BIONS pada jalur relatif yang sama dan berkas lama tidak disentuh. Berkas di FigCraft diperbarui pihak lain pukul 09:27 pada hari yang sama (setelah analisis Fase 1) dan sekarang memuat bagian ikon SVG serta pedoman format aset (§6.1). Isinya sejalan dengan dokumen ini, dengan satu perbedaan: berkas FigCraft merekomendasikan **WebP** untuk ilustrasi (diputuskan pengguna: WebP, lihat §9.3). Dokumen ini tidak menyalin atau menggantikan berkas tersebut.

---

## 0. Keputusan final pengguna (mengikat)

Keputusan berikut sudah ditetapkan dan diterapkan di seluruh dokumen ini. Tidak diajukan ulang.

| # | Keputusan | Penerapan |
|---|---|---|
| A | **Warna** mengikuti token FigCraft. Teal BNI `#006885` dari FE guide **tidak dipakai**. | §2, §4 |
| B | **Format uang** `Rp10.492.500,00`, tanpa spasi setelah `Rp`. Format penyimpanan (string kanonik `"10492500.00"`) tetap terpisah dari format tampilan. | §6.1, §5.4 |
| C | **Format waktu** `14.06 WIB` (titik pemisah jam dan menit), zona waktu Asia/Jakarta. Timestamp sumber tidak berubah. | §6.2, §5.5 |
| D | **SimulationBanner** mengikuti desain dan wording prototype. | §7 |
| E | **Toggle "Akun asli"** boleh tampil hanya sebagai elemen nonaktif dengan indikasi belum tersedia. Tanpa fungsi aktivasi, tanpa backend. | §8 |
| F | **Aset:** SVG diprioritaskan bila ada, PNG diterima bila hanya itu yang tersedia. Tidak ada konversi SVG ke PNG, tidak ada emoji atau ilustrasi generik sebagai pengganti. | §9 |

### 0.1 Keputusan tambahan (14 Des 2026, setelah review spesifikasi)

| # | Keputusan | Penerapan |
|---|---|---|
| G | **MockDataBadge** dan **ModeSwitch** disetujui. "Akun asli" tetap disabled dengan "(segera hadir)", tanpa aktivasi atau backend. SimulationBanner, MockDataBadge, dan ModeSwitch berfungsi berbeda dan tidak digabung. | §5.11, §5.13, §8 |
| H | State input **invalid, disabled, readOnly** disetujui sesuai turunan token. Harus konsisten dengan prototype dan aksesibel. | §5.2 |
| I | Ilustrasi raster memakai **WebP** berkanal alfa (total PNG sekitar 64 MB). PNG asli di FigCraft dipertahankan. Salinan WebP dibuat bertahap per batch halaman, hanya untuk aset yang dipakai, dengan resolusi sesuai kebutuhan tampilan. Ikon dan logo SVG tidak dikonversi. | §9.3 |
| J | **Responsive** mengikuti prinsip FE guide. Uji 375, 768, 1280, dan 1440 px. Layout desktop tidak dipaksakan ke mobile. | §4.6 |
| K | Tanda minus tampilan **U+2212** (`−`). Bayangan kartu **sangat tipis**; bila screenshot tampak datar, screenshot yang diutamakan. | §4.1, §5.4 |
| L | Penyesuaian dokumentasi disetujui: FE guide salinan (v1.3.1-JS), Batch Plan, dokumen Batch 2, dokumen Batch 3. Dokumen referensi asli tidak diubah. | §11.4 |
| M | Komponen **Icon** sederhana dibuat di Batch 3 dari SVG asli FigCraft, tanpa library ikon. | §5.12, §9.1 |
| N | Lingkup Batch 3 tetap sesuai Batch Plan. Tidak ada halaman login, dashboard, atau fitur lain. | §11 |

Prinsip rujukan: prototype FigCraft adalah acuan visual utama. FE Developer Guide adalah acuan arsitektur, kontrak data, dan standar teknis. Konflik dilaporkan di §12 dan tidak diputuskan sepihak.

---

## 1. Ringkasan visual BIONS

- **Gaya:** terang, bersih, mengikuti rasa wondr by BNI. Tombol pil teal muda, kartu besar dengan sudut 24, ilustrasi datar berwarna. [F][S]
- **Tiga pilar:** INVEST (teal muda), LEARN (oranye muda), CONNECT (ungu muda). [F]
- **Strip simulasi** berwarna lime di bawah header, hadir di semua layar pengguna termasuk Masuk. [S]
- **Hierarki lewat ukuran.** Bold hanya untuk judul halaman, angka keuangan utama, label tombol, dan menu aktif. Satu keluarga font: Verdana. [F]
- **Status tidak bergantung pada warna.** Naik/turun selalu disertai panah ▲ ▼ atau tanda "—", plus teks. [S]
- **Tata letak:** frame desktop 1440, konten maksimum 1280, dua kolom 776 + 480 dengan jarak 24. [F]
- **Latar halaman** abu sangat terang `#F3F5F7`, kartu putih. [F]

---

## 2. Palet warna final

Seluruh nilai **[F]**, dari koleksi variabel "BIONS Web Tokens" (mode Light). Rasio kontras dihitung sendiri.

### 2.1 Peran yang diminta

| Peran | Token FigCraft | Hex | Catatan |
|---|---|---|---|
| **Primary (aksi)** | `ui/action` | `#71DBD3` | Isi tombol utama. Teks di atasnya `#18222E` (9,77:1). Hover `#5CCFC5` (teks 8,56:1). |
| **Primary (fokus, terpilih)** | `ui/primary` | `#0B7A70` | Cincin fokus, tepi input fokus, baris terpilih. 5,21:1 di atas putih, 4,77:1 di atas `#F3F5F7`. |
| Teks teal | `ui/primary-ink` | `#0A6B62` | 6,38:1 di atas putih. |
| **Secondary** | tidak ada token bernama "secondary" **[?]** | `#0B7A70` dan `#F26522` | Tombol Secondary di desain berlatar putih bertepi `#5F6873`. Aksen oranye dipakai untuk penanda menu aktif dan ikon bintang. Lihat §12. |
| **Background** | `surface/bg` | `#F3F5F7` | |
| **Surface** | `surface/panel` | `#FFFFFF` | |
| **Border (kontrol)** | `text/ink-3` | `#5F6873` | Tepi input dan tombol Secondary. 5,65:1 di atas putih. |
| **Border (dekoratif)** | `surface/line` | `#D9DEE3` | Garis pemisah, bukan batas kontrol. |
| **Text primary** | `text/ink` | `#18222E` | 16,07:1 di atas putih. |
| **Text secondary** | `text/ink-2` | `#4A5563` | 7,58:1. |
| Text tertiary / redup | `text/ink-3` | `#5F6873` | 5,65:1 di atas putih, 5,17:1 di atas `#F3F5F7`. **Jangan di atas lime**: 4,33:1. |
| **Success** | `status/gain` + `gain-soft` | `#1E7B4A` + `#E4F4EA` | Teks di atas soft 4,62:1. |
| **Warning** | `status/warning-ink` + `warning-soft` | `#8A5A00` + `#FFF3D6` | 5,37:1. |
| **Danger** | `status/loss` + `loss-soft` | `#B42318` + `#FCE8E8` | 5,59:1 di atas soft. |
| **Info** | `ui/primary-soft` + `primary-ink` | `#E3F4F1` + `#0A6B62` | Dipakai komponen Notice nada Info (5,61:1). |
| **Disabled** | `ui/action-disabled` dan `surface/disabled` | `#A7ECE8` dan `#E6E9EC` | Tombol utama nonaktif: teks `#4A5563` di atas `#A7ECE8` = 5,70:1. |

### 2.2 Warna lain yang dipakai komponen

| Token | Hex | Dipakai oleh |
|---|---|---|
| `status/sim` | `#D6EC6A` | SimulationBanner, label Simulasi. Teks `#18222E` 12,29:1. |
| `status/proposal` + `proposal-soft` | `#7A4FD1` + `#F0EAFB` | Badge Usulan (tepi putus-putus). 4,62:1. |
| `brand/teal-deep` | `#004B4C` | Avatar simbol, sidebar staf, segmen "Akun asli" aktif (tidak dipakai di Batch 3). |
| `brand/teal` | `#00A9AC` | Aksen non-teks saja. 2,89:1, **dilarang untuk teks**. |
| `brand/orange` / `orange-strong` / `orange-ink` / `orange-soft` | `#F26522` / `#C94E15` / `#B3420E` / `#FDEBDD` | Indikator aktif, bintang pantauan, tautan, permukaan LEARN. |
| `pillar/invest`, `pillar/connect` | `#D9F4F1`, `#E7E3FF` | Chip pilar (belum di Batch 3). |
| `nav/ink`, `nav/active-bg` | `#C7D7D8`, `#1A5D5E` | Sidebar staf (di luar Batch 3). |
| Palet ilustrasi (8 warna) | `#FF7101 #FED501 #D9E543 #46C1AD #7AD1CD #B57FDF #FFA5AE #FDF1D4` | Dekorasi saja. Tidak dibuat token UI. |

### 2.3 Warna FE guide yang **tidak** dipakai (keputusan A)

`#006885` (teal), `#087F67` (gain), `#B94716` (oranye), `#F4F7F8` (background). Digantikan token FigCraft di atas. Nama token FE guide (`--color-bions-*`) tidak dipakai; lihat §4.

---

## 3. Tipografi

**Font family:** `Verdana, Geneva, sans-serif` untuk seluruh UI, termasuk kontrol form (`font: inherit`). Inter ada di berkas desain tetapi tidak dipakai di layar mana pun, jadi tidak dimuat. [F]

| Style (FigCraft) | Ukuran / tinggi baris | Bobot | Pemakaian |
|---|---|---|---|
| `BIONS/Display/Amount` | 37 / 48 | Bold | Angka keuangan utama (total ekuitas, harga simbol) |
| `BIONS/Heading/Page` | 32 / 40 | Bold | Judul halaman |
| `BIONS/Heading/Section` | 23 / 32 | Regular | Judul kartu. Angka sekunder 23 Bold |
| `BIONS/Heading/Sub` | 15 / 20 | Bold | Sub-judul |
| `BIONS/Body/Default`, `Strong` | 14 / 22 | Regular, Bold | Isi, label tombol |
| `BIONS/Label/Default`, `Strong` | 13 / 18 | Regular, Bold | Label form, tautan, tabel |
| `BIONS/Caption` | 12 / 16 | Regular | Keterangan, badge |

Ukuran tidak ber-style tetapi dipakai: 18 px (95 teks), 15 px Regular (77 teks), 16 px (2 teks). Perlakuan di implementasi: dipetakan ke style terdekat dan dicatat, tidak dijadikan token baru kecuali disetujui **[?]**.

**Hierarki:** ukuran lebih penting daripada ketebalan. Jangan menambah Bold di luar daftar pemakaian di §1.

**Angka:** Verdana memakai angka selebar tetap, sehingga kolom angka rata kanan tampak lurus tanpa `font-variant-numeric`.

**Fallback font:** Verdana tidak ada di Linux/Android. `Geneva, sans-serif` tetap dipasang. Penampilan di platform tersebut akan sedikit berbeda dan perlu dicatat di README (§11).

---

## 4. Design tokens

### 4.1 Pemetaan ke Tailwind CSS v4 (`@theme`)

Nama utilitas diturunkan dari nama variabel (mis. `--color-action` menghasilkan `bg-action`, `text-action`, `border-action`).

```css
@import "tailwindcss";

@theme {
  /* Font */
  --font-sans: Verdana, Geneva, sans-serif;

  /* Warna: aksi */
  --color-action: #71dbd3;
  --color-action-hover: #5ccfc5;
  --color-action-disabled: #a7ece8;
  --color-primary: #0b7a70;
  --color-primary-ink: #0a6b62;
  --color-primary-soft: #e3f4f1;

  /* Warna: teks, permukaan, garis */
  --color-ink: #18222e;
  --color-ink-2: #4a5563;
  --color-ink-3: #5f6873;
  --color-bg: #f3f5f7;
  --color-panel: #ffffff;
  --color-line: #d9dee3;
  --color-disabled: #e6e9ec;

  /* Warna: status */
  --color-gain: #1e7b4a;
  --color-gain-soft: #e4f4ea;
  --color-loss: #b42318;
  --color-loss-soft: #fce8e8;
  --color-warning: #8a5a00;
  --color-warning-soft: #fff3d6;
  --color-sim: #d6ec6a;
  --color-proposal: #7a4fd1;
  --color-proposal-soft: #f0eafb;

  /* Warna: merek dan pilar */
  --color-teal-deep: #004b4c;
  --color-brand-teal: #00a9ac;
  --color-orange: #f26522;
  --color-orange-strong: #c94e15;
  --color-orange-ink: #b3420e;
  --color-orange-soft: #fdebdd;
  --color-pillar-invest: #d9f4f1;
  --color-pillar-learn: #fdebdd;
  --color-pillar-connect: #e7e3ff;

  /* Radius */
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-card: 24px;
  --radius-pill: 999px;
  --radius-badge: 4px;   /* ditambahkan Fase 4: Badge FigCraft, tanpa variabel di desain */

  /* Bayangan */
  --shadow-card: 0 1px 3px rgb(24 34 46 / 0.06);
  --shadow-overlay: 0 24px 16px rgb(24 34 46 / 0.16);

  /* Teks (ukuran + tinggi baris) */
  --text-display: 37px;   --text-display--line-height: 48px;
  --text-display-sm: 28px; --text-display-sm--line-height: 36px; /* ditambahkan Fase 4: layar sempit, bukan di FigCraft */
  --text-page: 32px;      --text-page--line-height: 40px;
  --text-section: 23px;   --text-section--line-height: 32px;
  --text-sub: 15px;       --text-sub--line-height: 20px;
  --text-body: 14px;      --text-body--line-height: 22px;
  --text-label: 13px;     --text-label--line-height: 18px;
  --text-caption: 12px;   --text-caption--line-height: 16px;

  /* Layout */
  --container-page: 1280px;
  --container-col-major: 776px;
  --container-col-minor: 480px;

  /* Transisi */
  --default-transition-duration: 140ms;
  --default-transition-timing-function: cubic-bezier(0.2, 0, 0, 1);
}

body { font-family: var(--font-sans); color: var(--color-ink); background: var(--color-bg); }
button, input, select, textarea { font: inherit; }
```

Catatan teknis:
- Nama `--radius-sm/md/lg` menimpa nilai bawaan Tailwind untuk `rounded-sm/md/lg`. Ini disengaja agar kelas standar mengikuti desain. Kelas `rounded-xl` dan seterusnya tetap nilai bawaan dan **tidak dipakai**.
- Palet warna bawaan Tailwind tidak dihapus (`--color-*: initial` tidak dipakai) agar tidak mengganggu alat lain. Aturan tim: hanya token BIONS yang boleh dipakai di komponen. Penegakannya lewat review, bukan konfigurasi.
- FE guide §5.1 mewajibkan string kelas lengkap dalam mapping. Jangan membuat kelas dinamis seperti `bg-${tone}`.
- `--shadow-card` (keputusan K): hanya lapisan pertama style `BIONS/Elevation/Card` (0 1 3 pada 6%) **[F]**. **Pemakaian setelah review Fase 4:** kartu pada screenshot FigCraft datar, jadi `QuoteSummary` **tidak** memakai bayangan (aturan: bila screenshot datar, screenshot yang diikuti). Token tetap tersedia untuk kartu yang kelak memang bersombra. `--shadow-overlay` hanya untuk dialog dan menu.

### 4.2 Spasi

Skala desain: 4, 8, 12, 16, 24, 32, 48 **[F]**. Tailwind memakai satu basis 4 px, jadi tidak perlu token spasi sendiri: `1`=4, `2`=8, `3`=12, `4`=16, `6`=24, `8`=32, `12`=48. Nilai di luar skala (mis. 20 untuk padding tombol, 10 untuk padding chip) ditulis sebagai nilai arbitrer yang tercatat di spesifikasi komponen.

### 4.3 Radius

| Token | Nilai | Pemakaian |
|---|---|---|
| `sm` | 8 | Fokus tautan, segmen mode, area teks |
| `md` | 12 | Input, kartu mode switch |
| `lg` | 16 | Notice |
| `card` | 24 | Kartu (paling sering: 389 layer) |
| `pill` | 999 | Tombol, kolom pencarian, chip |
| `badge` | 4 | Badge (StatusBadge, MockDataBadge). Token `--radius-badge` ditambahkan karena FigCraft tidak punya variabel untuk 4; nilainya diukur dari komponen Badge **[F]**. |

### 4.4 Focus ring **[F]**

- **Tombol (pil):** cincin **3 px di luar** tepi, warna `#0B7A70`, tanpa blur dan tanpa offset. Primary memakai stroke luar 3 px, Secondary memakai drop shadow spread 3 px. Hasil visualnya sama.
- **Tautan (Link):** cincin yang sama dengan radius 8.
- **Input:** tepi berubah menjadi **2 px `#0B7A70`** di dalam.
- Implementasi (Fase 4, satu sumber di `styles/index.css`): utilitas `focus-ring` (`:focus-visible`, cincin 3 px) untuk tombol dan tautan; `focus-box` (`:focus-within`, tepi dan outline 2 px di dalam, ukuran tidak bergeser) untuk kotak input dan SearchBar; `focus-ring-within` (cincin 3 px dari kontrol di dalam) untuk input invalid yang tepinya sudah merah.
- Jangan menghapus fokus tanpa pengganti. Tes memeriksa kemunculan fokus lewat keyboard.

### 4.5 Transisi

Desain asli hanya memuat hover tombol **160 ms, ease-out** **[F]**. Sejak panduan gerak (`design-reference/animation-guides/BIONS-Web-Motion-Guide.md`), semua gerakan mengikuti panduan itu dan ditulis di `src/styles/motion.css`: warna 140 ms, masuk 180 ms, panel 240 ms, tanda perubahan 360 ms. Komponen memakai kelas `mo-*`, bukan utilitas `animate-*` atau `transition-*` Tailwind. Tanpa gerakan adalah keadaan dasar: semua animasi hanya berlaku di dalam `prefers-reduced-motion: no-preference` dan saat `<html>` tidak memuat `data-motion="reduce"`. Angka, uang, error, fokus, dan apa pun yang ditutup selalu langsung.

### 4.6 Responsive (keputusan J)

Prototype hanya mendesain desktop 1440. Perilaku di bawah itu mengikuti prinsip FE guide §5.3 dan **ditandai [D]** (diturunkan, bukan dari desain).

- **Pendekatan:** mobile-first. Breakpoint bawaan Tailwind: `md` 768, `lg` 1024, `xl` 1280. Tidak ada breakpoint khusus.
- **Lebar uji wajib:** 375 (mobile), 768 (tablet), 1280 (desktop), 1440 (acuan prototype). Pada 1440 hasilnya harus sama dengan prototype.
- **Aturan umum:** tanpa scroll horizontal pada halaman; target sentuh ≥ 44 px; teks dapat diperbesar 1,5×; nilai yang dibutuhkan untuk konfirmasi (uang, status, jumlah) tidak boleh terpotong; label dan status tidak disembunyikan di layar kecil.
- **Padding kontainer** [D]: `px-4` (di bawah 768), `md:px-6`, `xl:px-20` (80 px seperti prototype pada 1440), lebar maksimum 1280.

| Komponen | Perilaku di layar sempit [D] |
|---|---|
| SimulationBanner | Teks dan aksi membungkus ke beberapa baris, tinggi mengikuti isi (minimum 36). Tidak pernah disembunyikan. |
| MoneyText `display` | Token `text-display-sm` (28/36, bukan di FigCraft; diturunkan) di bawah 768, `text-display` (37/48) mulai 768. Terverifikasi di browser: `Rp10.492.500,00` muat di 375 px; di 320 px dengan scrollbar klasik 15 px terlampaui sekitar 6 px (lihat dokumen Batch 3). |
| QuoteSummary | Menyusun vertikal di bawah 1024 px (`lg`): identitas, harga dan perubahan, lalu badge dan aksi. Satu baris mulai 1024 px; di 768 px tata letak satu baris terbukti terlalu sempit. Pemisah vertikal disembunyikan di bawah `lg`. |
| SearchBar | `w-full`; batas 360 hanya dari `md`. |
| FormField / TextInput | Selebar wadah. Label tetap di atas kontrol. |
| Button | Lebar mengikuti isi; pemakai dapat memakai `fullWidth` pada layout form sempit. Tinggi 44 tetap. |
| ModeSwitch | Dua segmen tetap berdampingan; teks "Akun asli (segera hadir)" boleh membungkus dua baris dengan tinggi segmen minimal 44. |
| MockDataBadge, StatusBadge | Tidak membungkus di tengah kata; wadah induk yang membungkus antarbadge. |

---

## 5. Spesifikasi komponen

Konvensi umum untuk semua komponen:
- JavaScript (ES6+) dengan JSX. File `.jsx`, named export, satu komponen per file. Kontrak props didokumentasikan dengan JSDoc dan `PropTypes` tidak dipakai (FE guide §4.4).
- React 19: `ref` diteruskan sebagai prop biasa, tanpa `forwardRef`.
- Semua kelas Tailwind ditulis lengkap dalam objek mapping.
- Setiap komponen menerima `className` untuk penyesuaian tata letak. Tidak ada override warna lewat `className`.
- Tombol selalu memiliki `type` eksplisit (default `"button"`).
- Target sentuh minimal **44 × 44 px** untuk elemen interaktif.
- Teks wajib ada untuk status. Warna tidak boleh menjadi satu-satunya pembeda.
- **Opsi tak dikenal** (variant, tone, size): jatuh ke default yang aman dan memanggil satu pembantu bersama `warnUnknownOption` (`components/warn.js`, hanya di mode dev). Satu-satunya pengecualian adalah `Icon` yang tidak punya default aman (merender kosong dan `console.error`).
- **Pola callback:** elemen yang membungkus satu kontrol native meneruskan handler native (`TextInput.onChange(event)`), sehingga dapat dipakai seperti `<input>`. Widget komposit memberi callback semantik (`SearchBar.onValueChange(value)`, `onSubmit(value)`, `SimulationBanner.onAction()`). Aturan ini mempertahankan kontrak props yang ada.
- **Pembantu bersama:** arah nilai uang (`moneyDirection` di `utils/money.js`) dan kelas warnanya (`atoms/direction.js`) dipakai MoneyText dan QuoteSummary; gaya fokus kotak input dan cincin fokus ada sebagai utilitas CSS (`focus-box`, `focus-ring`, `focus-ring-within`).

### 5.1 Button (atom)

**Fungsi:** aksi utama, sekunder, dan tautan aksi. **Referensi:** component set `Button` (11 varian) **[F]**.

| Variasi | Isi | Teks | Tepi | Hover | Nonaktif |
|---|---|---|---|---|---|
| `primary` | `#71DBD3` | Bold 14, `#18222E` | tanpa | isi `#5CCFC5` | isi `#A7ECE8`, teks `#4A5563` |
| `secondary` | `#FFFFFF` | Bold 14, `#18222E` | `#5F6873`, 1 px **[?]** | isi `#F3F5F7` | tepi `#D9DEE3`, teks `#5F6873` |
| `link` | transparan | Bold 13, `#18222E`, bergaris bawah **[S]** | tanpa | (tidak ada varian Hover) | **[D]** teks `#5F6873` |

**Ukuran:** tinggi 44, padding horizontal 20 (link: 4), lebar mengikuti isi. Radius pil (link: tanpa, fokus 8). Jarak ikon-ke-label 8.
**State:** default, hover, `focus-visible` (§4.4), `loading`, `disabled`. Tidak ada state Pressed di desain **[F]**; jangan menambah.
**Loading [F]:** lebar mengikuti isi (contoh 151 px), spinner 14 px di kiri label, label berubah (contoh "Mengirim…"), klik diabaikan. Gunakan `aria-busy="true"` dan pertahankan fokus.

**Props:**

| Prop | Tipe | Default | Catatan |
|---|---|---|---|
| `variant` | `'primary' \| 'secondary' \| 'link'` | `'primary'` | |
| `type` | `'button' \| 'submit' \| 'reset'` | `'button'` | |
| `loading` | boolean | `false` | Menampilkan Spinner dan `loadingLabel` |
| `loadingLabel` | string | `'Memproses…'` | Kata pada desain ("Mengirim…") disesuaikan per aksi oleh pemakai |
| `disabled` | boolean | `false` | |
| `fullWidth` | boolean | `false` | Lebar kartu masuk (400) **[S]** |
| `onClick`, `children`, `className`, `...rest` | | | `children` wajib berisi teks |

Aturan: tombol ikon-saja wajib `aria-label`. Saat `loading` atau `disabled`, `onClick` tidak dipanggil.

### 5.2 TextInput (atom)

**Fungsi:** input teks satu baris. **Referensi:** frame `input` (191 kemunculan; belum berupa component set) **[F]**.

| Properti | Nilai |
|---|---|
| Tinggi | **48** (varian 44 pada beberapa layar order) |
| Radius | 12 |
| Isi | `#FFFFFF` |
| Tepi default | `#5F6873`, 1 px **[?]** |
| Tepi fokus | `#0B7A70`, **2 px** di dalam **[F]** |
| Padding horizontal | 16 |
| Teks | 14 Regular, `#18222E` |
| Placeholder | 14 Regular, `#5F6873` **[S]** |
| Lebar | mengisi wadah (288–712; 400 pada kartu Masuk) |

**State:** default, hover (tidak digambar, tanpa perubahan **[D]**), fokus, `invalid`, `readOnly`, `disabled`. Keputusan H: tiga state turunan di bawah **disetujui**.
- `invalid` **[D]**: tepi `#B42318` 2 px, pesan galat ada di FormField, bukan di dalam input.
- `readOnly` **[D, direvisi pada review Fase 4]**: isi `#F3F5F7` dan **tepi `#5F6873` (`ink-3`, 5,65:1 di atas putih dan 5,17:1 di atas `#F3F5F7`)**, sama dengan input normal; dibedakan dari normal oleh isi abu, dan dari disabled oleh tepi dan teks yang tidak redup. Alasan: WCAG 1.4.11 mensyaratkan batas komponen minimal 3:1 dan read-only tidak termasuk pengecualian komponen nonaktif. Catatan: desain FigCraft menampilkan kotak read-only hanya dengan isi abu (tanpa tepi) sehingga ini menyimpang dari screenshot demi aksesibilitas, atas persetujuan pengguna.
- `disabled` **[D]**: isi `#E6E9EC`, teks `#5F6873` (4,64:1), tepi `#D9DEE3`. Memakai atribut `disabled` asli.

**Aksesibilitas state input (disetujui):**
- `invalid`: `aria-invalid="true"` dan `aria-describedby` menunjuk pesan galat di FormField. Galat dikomunikasikan dengan teks dan ikon info, bukan hanya warna tepi. Pesan galat memakai `role="alert"`.
- `readOnly`: atribut `readOnly` asli (tetap dapat difokus dan disalin, nilainya ikut terkirim). Isi abu terang membedakannya dari input aktif; tepi fokus tetap terlihat.
- `disabled`: tidak dapat difokus dan tidak terkirim; alasan nonaktif, jika penting, dijelaskan lewat teks petunjuk di FormField, bukan tooltip.
- Cincin fokus tidak pernah dihapus pada state apa pun yang dapat difokus. Kontras teks input semua state minimal 4,5:1 (placeholder dan teks disabled diperiksa).
- Slot kanan opsional (`endAdornment`), mis. tombol teks "Tampilkan" berwarna `#0A6B62` pada kolom sandi **[S]**. Logika tampil/sembunyi sandi bukan bagian Batch 3.

**Props:** `id` (wajib; biasanya dari FormField), `value`, `onChange`, `type` (`'text'` default), `invalid`, `readOnly`, `disabled`, `placeholder`, `inputMode`, `autoComplete`, `endAdornment`, `aria-describedby`, `className`, `...rest`. Komponen terkontrol. Tidak ada konversi nilai bawaan: untuk uang, nilai tetap string yang dikelola pemanggil (`parseMoneyInput`).

### 5.3 StatusBadge (atom)

**Fungsi:** label status ringkas. **Referensi:** component set `Badge` (7 nada) **[F]**.

Ukuran seragam: tinggi 24, radius 4, padding 4 vertikal dan 8 horizontal, teks 12 (hanya `simulasi` Bold, lainnya Regular).

| `tone` | Isi | Teks | Kontras | Contoh di desain |
|---|---|---|---|---|
| `simulasi` | `#D6EC6A` | `#18222E` Bold | 12,29:1 | "Simulasi — uang virtual" |
| `usulan` | `#F0EAFB`, tepi putus-putus | `#7A4FD1` | 4,62:1 | "Usulan, belum ada di server" |
| `naik` | `#E4F4EA` | `#1E7B4A` | 4,62:1 | "Terisi" |
| `turun` | `#FCE8E8` | `#B42318` | 5,59:1 | "Ditolak" |
| `menunggu` | `#FFF3D6` | `#8A5A00` | 5,37:1 | "Menunggu konfirmasi" |
| `aktif` | `#E3F4F1` | `#0A6B62` | 5,61:1 | "Aktif di pasar" |
| `netral` | `#E6E9EC` | `#4A5563` | 6,22:1 | "Dibatalkan" |

**State:** tanpa state interaktif (tidak dapat difokus).
**Props:** `tone` (wajib, salah satu nilai di atas; nilai tak dikenal jatuh ke `netral` dengan peringatan dev), `children` (teks wajib), `className`.
**Aturan:** status tidak boleh dikomunikasikan hanya oleh warna. Teks label wajib.

**Pemetaan status order ke nada (diusulkan, dipakai di batch order; bukan bagian komponen):** satu modul bersama berisi label dan nada (FE guide §5.1, §14.3). Label dengan tanda * terlihat di desain.

| Status backend | Label | `tone` |
|---|---|---|
| QUEUED | Antre **[?]** | `menunggu` |
| PENDING_ACK | Menunggu konfirmasi* | `menunggu` |
| WORKING | Aktif di pasar* | `aktif` |
| PARTIALLY_FILLED | Terisi sebagian* | `aktif` **[?: nada pada screenshot teal muda]** |
| FILLED | Terisi* | `naik` |
| CANCELED | Dibatalkan* | `netral` |
| REJECTED | Ditolak* | `turun` |
| EXPIRED | Kedaluwarsa* | `netral` |
| UNKNOWN | Status belum pasti **[?]** | `menunggu` (jangan pernah memetakan status tak dikenal ke "selesai") |

### 5.4 MoneyText (atom)

**Fungsi:** menampilkan uang dari string kanonik. **Referensi:** style `Display/Amount`, `Amount/Secondary`, contoh `Rp10.492.500,00` pada Beranda **[F][S]**.

**Aturan format (keputusan B):**
- Masukan: string kanonik `"-?\d+\.\d{2}"` atau `null`. Tampilan: `Rp` + angka tanpa spasi, titik ribuan, koma desimal, selalu dua digit: `Rp10.492.500,00`, `Rp0,00`.
- Tanda (keputusan K): negatif ditampilkan `−Rp492.500,00` memakai tanda minus U+2212 seperti persen di prototype ("−1,20%") **[S]**. Utilitas tetap menghasilkan tanda hubung ASCII `-`; penggantian ke `−` dilakukan di lapisan presentasi saja. Prop `signed` menambah `+` pada nilai positif (`+Rp492.500,00`) **[S]**.
- `symbol={false}` menampilkan angka saja (`5.500,00`), dipakai untuk harga instrumen yang di prototype tidak diberi `Rp` (daftar saham, detail saham) **[S]**.
- `null` atau `undefined` **tidak pernah** menjadi nol. Tampil `placeholder` (default `Belum tersedia`). Di sel tabel pemanggil memberi `placeholder="—"` dan keterangan terpisah, seperti prototype ("Volume, nilai transaksi, dan frekuensi belum tersedia") **[S]**.
- Nilai bukan string kanonik: tampil teks `Data tidak valid` dan `console.error` pada mode dev. Komponen tidak melempar galat saat render.
- Tidak ada `Number`, `parseFloat`, atau float di jalur format. Gunakan utilitas Batch 2 yang disesuaikan (§6.1).

**Variasi ukuran:** `display` (37/48 Bold; 28/36 di bawah 768 px), `secondary` (23/32 Bold), `body` (14/22), dan `label` (13/18, dipakai baris perubahan di QuoteSummary sesuai FigCraft). Ukuran tak dikenal jatuh ke `body` dengan peringatan dev.
**Nada:** `default` (`#18222E`), `gain` (`#1E7B4A`), `loss` (`#B42318`), `auto`. Dengan `trend` (atau `tone="auto"`) komponen menambah panah ▲ (naik, `#1E7B4A`), ▼ (turun, `#B42318`), atau "—" (nol) sebelum nominal **[S]**. Panah adalah SVG inline 10×8 isi penuh (`aria-hidden`), nada `auto` memakai tanda dan teks, bukan warna saja. Pembaca layar mendapat teks lengkap ("naik", "turun") lewat `<span className="sr-only">`.

**Props:** `value` (string kanonik atau `null`), `size`, `tone`, `signed`, `trend`, `symbol`, `placeholder`, `className`. Elemen: `<span>`.
**Perataan:** angka di tabel rata kanan oleh pemanggil.

### 5.5 Timestamp (atom)

**Fungsi:** menampilkan instan UTC dan tanggal bisnis. **Referensi:** "10 Des 2026, 14.06 WIB", "Penutupan 2 Mar 2026", "14.05 WIB" **[S]**.

| `kind` | Masukan | Tampilan | Contoh |
|---|---|---|---|
| `datetime` (default) | instan UTC `…Z` | `D MMM YYYY, HH.mm WIB` | `10 Des 2026, 14.06 WIB` |
| `time` | instan UTC `…Z` | `HH.mm WIB` | `14.05 WIB` |
| `date` | tanggal bisnis `YYYY-MM-DD` | `D MMM YYYY` | `1 Des 2026` |

- `withSeconds` menambah detik: `14.06.45 WIB`.
- Instan selalu dirender di Asia/Jakarta (WIB, UTC+7) dengan `Intl.DateTimeFormat` ber-`timeZone` eksplisit. Tanggal bisnis tidak melewati objek `Date` sehingga tidak bergeser zona.
- Elemen `<time dateTime="…">`. `dateTime` berisi nilai sumber persis (tidak diubah).
- `null`/`undefined`: tampil `placeholder` (default `Belum tersedia`), bukan epoch dan bukan waktu sekarang.
- Nilai tak valid: tampil `Waktu tidak valid` dan `console.error` pada mode dev. Tidak melempar saat render.
- Tipografi mengikuti pembungkus (biasanya 12/16 atau 13/18, `#4A5563` atau `#5F6873`). Waktu relatif ("2 jam lalu", "kemarin" pada Komunitas) **bukan** bagian Batch 3 dan memerlukan `now` yang disuntikkan.

**Props:** `value`, `kind`, `withSeconds`, `placeholder`, `className`.

### 5.6 Spinner (atom)

**Fungsi:** indikator proses. **Referensi:** elemen `spinner` pada varian Button Loading: lingkaran 14×14, garis `#18222E` **[F]**.

- Ukuran: `sm` 14 (dalam tombol, **[F]**), `md` 20 dan `lg` 32 **[D]**. Garis 2 px **[D]**, busur terbuka, warna `currentColor` agar mengikuti konteks.
- Animasi: kelas `mo-spin`, putaran terbatas lalu diam (panduan gerak: tidak ada animasi tanpa akhir). Dengan `prefers-reduced-motion: reduce` tidak berputar. Label teks selalu tampil.
- Aksesibilitas: berdiri sendiri memakai `role="status"` dan label teks ("Memuat…"). Di dalam Button spinner `aria-hidden` karena label tombol sudah menjelaskan.

**Props:** `size` (`'sm' | 'md' | 'lg'`, default `md`), `label` (default `Memuat…`), `decorative` (boolean, default `false`), `className`.

### 5.7 FormField (molekul)

**Fungsi:** label, kontrol, petunjuk, dan pesan galat sebagai satu unit. **Referensi:** pola layar Masuk (label "Email", "Sandi") **[S]**; tidak ada component set.

| Elemen | Gaya |
|---|---|
| Label | 13/18 Regular `#18222E`, di atas kontrol, jarak ke kontrol 8 **[S]** |
| Penanda wajib | teks "(wajib)" pada label, bukan hanya tanda bintang **[D]** |
| Petunjuk (`hint`) | 12/16 atau 13/18 `#4A5563`, di bawah kontrol, jarak 8 **[S]** |
| Galat (`error`) | 13/18 `#B42318` dengan ikon info dan teks, `role="alert"`, menggantikan petunjuk **[D]** |
| Jarak antar field | 24 **[S]** |

**Cara kerja (implementasi):** `children` berupa fungsi yang menerima objek `{ id, 'aria-describedby', 'aria-required', invalid }` yang dapat langsung di-spread ke `TextInput` (`{(control) => <TextInput {...control} />}`), agar tidak ada kloning elemen tersembunyi. FormField membuat `id` dengan `useId` dan menghubungkan `<label htmlFor>` dan `aria-describedby` ke petunjuk atau galat. Galat menggantikan petunjuk dan memakai `role="alert"`. **`required` memakai `aria-required` dan teks "(wajib)", bukan atribut native `required`**, supaya gelembung validasi browser tidak bersaing dengan pesan galat aplikasi (keputusan Fase 4). Pemanggil yang memang ingin validasi native dapat mengirim `required` langsung ke `TextInput`.

**Props:** `label` (wajib), `error`, `hint`, `required`, `children` (fungsi), `className`.

### 5.8 SearchBar (molekul)

**Fungsi:** kolom pencarian atau penyaringan lokal. **Referensi:** kolom pil pada Pasar **[F][S]**.

| Properti | Nilai |
|---|---|
| Tinggi | 44 |
| Lebar | `w-full` dengan `max-w-[360px]` (360 pada desktop) |
| Bentuk | pil, isi putih, tepi `#5F6873` |
| Ikon | `icon-search.svg` di kiri (24, garis 1,75), `#18222E` |
| Teks / placeholder | 14 Regular / `#5F6873` |
| Keterangan bawah (`hint`) | 12/16 `#4A5563`, mis. "Pencarian ke seluruh pasar belum tersedia." **[S]** |

**State:** default, fokus (cincin seperti TextInput, 2 px `#0B7A70`), terisi, nonaktif **[D]**.
**Perilaku:** terkontrol, memakai `<form role="search">` dan `<input type="search">`. Label wajib: `aria-label` atau label tersembunyi visual. Debounce dan pencarian server bukan tanggung jawab komponen (FE guide §8.4).
**Props:** `value`, `onValueChange`, `onSubmit` (opsional), `label` (wajib), `placeholder`, `hint`, `disabled`, `className`.

### 5.9 QuoteSummary (molekul)

**Fungsi:** ringkasan kutipan satu instrumen. **Referensi:** header kartu Detail saham (DEMO-A) dan kartu indeks pada Pasar **[S]**; tidak ada component set.

Tata letak (desktop), kartu putih radius 24:
- **Kiri:** avatar simbol (kotak 56, radius 12, `#004B4C`, huruf Bold 23 putih; diverifikasi dari FigCraft), nama simbol (**Bold 23/32** `#18222E`, token `text-section`; diverifikasi dari FigCraft), nama instrumen (13 Regular `#4A5563`), garis pemisah vertikal.
- **Tengah:** harga terakhir (Display 37/48 Bold, tanpa `Rp` memakai MoneyText `symbol={false}`). **Satu baris di bawahnya:** perubahan (▲ `+150,00 (+2,80%)`, 13/18 Bold, berwarna naik/turun) lalu keterangan "dari penutupan kemarin, harga sintetis 14.05 WIB" (12/16 Regular `#5F6873` / `ink-3`, sama dengan FigCraft).
- **Kanan:** badge status sesi (mis. "Sesi simulasi buka", StatusBadge nada `aktif`) dan satu aksi (Button secondary, mis. "Hapus dari pantauan").
- Ukuran kartu (diverifikasi di browser pada 1440): tinggi **118 px**, sama dengan header FigCraft; padding 32 horizontal (`lg`) dan 24 vertikal; datar, tanpa bayangan.

**Keterangan waktu (`asOf`) setelah review Fase 4:** `asOf` tetap instan UTC dan nilainya tidak diubah (tetap di atribut `dateTime`). Bila jatuh pada hari yang sama di Asia/Jakarta dengan "sekarang", ditampilkan jam saja (`Timestamp kind="time"` → `14.05 WIB`); bila hari lain, tanggal dan jam (`kind="datetime"` → `9 Des 2026, 14.05 WIB`). Penentuan hari memakai `isSameJakartaDay` (kalender Jakarta, bukan UTC). "Sekarang" adalah prop opsional `now` (string UTC atau `Date`); bila tidak diberikan, dipakai waktu saat render pertama. Kontrak `Timestamp` tidak berubah.

**Data:** semua nilai uang adalah string kanonik atau `null`. Persentase perubahan **bukan imbal hasil investasi**: bidang ini belum ada di dokumen kontrak **[NOT DOCUMENTED]**, jadi komponen menerima `change` sudah berupa teks atau `null` dan tidak menghitungnya (FE guide §2.2, §15.1; D19: `returnPercent` kosong).

**State:** `loading` (kerangka dengan label "Memuat harga…"), `stale` (Notice data basi di atas atau di bawah kartu, `#FFF3D6`), `unavailable` (harga `null` menampilkan "Belum tersedia", tidak pernah 0), normal.
**Props:** `symbol`, `name`, `price`, `change` (`{ amount, percent }` atau `null`; `percent` berupa teks siap tampil), `asOf` (instan UTC), **`now`** (baru, opsional; string UTC atau `Date`), `caption`, `status` (node), `actions` (node), `stale`, `staleMessage`, `loading`, `className`.
Catatan: struktur kutipan ini mengikuti prototype dan kontrak simulator; bentuk data aslinya (`NOT DOCUMENTED` sebelum Batch 22) diisi dari mock Batch 5.

### 5.10 SimulationBanner

Lihat §7.

### 5.11 MockDataBadge

**Fungsi:** penanda bahwa data di layar berasal dari data contoh lokal (mock), bukan server. Wajib terlihat selama `VITE_API_MODE=mock`, dan terpisah dari SimulationBanner (rencana batch dan ADR 0002).

**Referensi visual: tidak ada di FigCraft (komponen dari batch plan).** Komponen ini ditentukan oleh rencana batch, bukan desain. Agar tidak mengarang warna, spesifikasinya disusun dari token yang ada: bentuk badge nada `usulan` (garis putus-putus, tinggi 24, radius 4, padding 4/8) **[D]** tetapi dengan warna netral supaya tidak ditafsirkan sebagai "Usulan" atau "Simulasi":

| Properti | Nilai **[D]** |
|---|---|
| Isi / teks / tepi | `#E6E9EC` / `#4A5563` (6,22:1) / putus-putus 1 px `#5F6873` |
| Teks | 12 Bold, "Data contoh" |
| Ikon | `icon-info.svg` 16 px di kiri, `aria-hidden` |
| Posisi | di dalam header layar atau kartu yang memuat data mock; satu badge per layar sudah cukup |

**Aturan:** komponen tidak menampilkan apa pun bila mode bukan `mock`. Implementasi: prop `visible` opsional; bila tidak diberikan, nilainya `VITE_API_MODE === 'mock'`. Batch 4 menggantinya dengan modul `config.js`. Props: `label` (default `Data contoh`), `visible`, `className`.

### 5.12 Icon (keputusan M)

**Fungsi:** menampilkan ikon vektor FigCraft dengan warna mengikuti teks. **Referensi:** 19 SVG di `bions-assets/ikon-svg/` **[F]**.

- Tanpa library ikon dan tanpa dependensi baru. **Implementasi:** berkas SVG asli disalin tak berubah ke `public/assets/icons/` dan dipakai sebagai CSS mask (`mask-image`) pada elemen berlatar `currentColor`. Ukuran, path, dan tebal garis 1,75 persis aslinya; warna mengikuti teks. Daftar nama → berkas ada di `Icon.jsx`.
- Batch 3 hanya menyertakan ikon yang dipakai: `search` (SearchBar), `info` (FormField, MockDataBadge). Ikon lain ditambahkan pada batch yang memakainya ("jangan menyalin yang tidak dipakai"). Nama mengikuti berkas: `icon-<nama>.svg` → `name="<nama>"`.
- Ukuran: 24 (default), 20, 16 melalui prop `size`. Warna dari `currentColor` (kelas teks pemanggil).
- Aksesibilitas: dekoratif secara default (`aria-hidden="true"`). Ikon yang membawa makna sendiri memakai prop `label` (menjadi `role="img"` dan `aria-label`).
- **Mode kontras tinggi (Fase 4):** karena ikon digambar lewat `background-color`, mode forced-colors membuatnya hilang. Elemen ikon diberi `forced-color-adjust: none` (kelas `forced-color-adjust-none`) sehingga `currentColor` (warna teks sistem) tetap dipakai. Diverifikasi di Chrome dengan forced-colors aktif: tanpa kelas itu ikon di lencana dan ikon pencarian tidak terlihat, dengan kelas itu keduanya terlihat.
- Daftar nama → berkas ada di `atoms/icons.js` (`ICON_FILES`, `iconUrl`), terpisah dari komponen agar bisa diuji. `iconUrl` hanya menerima kunci milik sendiri (nama seperti `constructor` ditolak).
- Nama ikon tidak dikenal: render tidak menampilkan apa pun dan `console.error` di mode dev (tidak ada ikon pengganti yang aman, jadi tidak memakai pola peringatan "pakai default"); tidak melempar saat render.

**Props:** `name` (wajib), `size` (default 24), `label`, `className`.
Panah ▲ ▼ bukan bagian `Icon`; keduanya SVG inline kecil di MoneyText (§5.4).

### 5.13 Pemisahan peran SimulationBanner, MockDataBadge, ModeSwitch (keputusan G)

Ketiganya **tidak digabung** dan tidak saling bergantung.

| Komponen | Menyatakan | Sumber data | Kapan tampil | Interaktif? |
|---|---|---|---|---|
| `SimulationBanner` | Semua saldo, harga, dan order adalah uang virtual (sifat produk) | Tetap, bukan data | Selalu, di semua layar pengguna | Tidak (aksi opsional hanya bila ada tujuan) |
| `MockDataBadge` | Data pada layar ini berasal dari data contoh lokal, bukan server (sifat sumber data) | `VITE_API_MODE=mock` | Hanya pada mode mock | Tidak |
| `ModeSwitch` | Mode akun: Simulasi aktif, Akun asli belum tersedia | Tetap, bukan data | Di header area pengguna | Tidak (satu segmen aktif, satu disabled) |

Aturan: badge mock tidak boleh dipakai untuk menggantikan banner simulasi (data server nyata di mode `real` tetap simulasi), dan banner tidak boleh menyiratkan data berasal dari server atau mock.

---

## 6. Format uang dan waktu

### 6.1 Uang (keputusan B)

| Lapisan | Format | Contoh |
|---|---|---|
| Penyimpanan / API / perhitungan | string kanonik 2 desimal, BigInt untuk aritmetika | `"10492500.00"` |
| Tampilan (UI) | `Rp` + angka tanpa spasi, `.` ribuan, `,` desimal | `Rp10.492.500,00` |
| Tampilan tanpa mata uang | angka saja | `5.500,00` |
| Tampilan bertanda | `+Rp492.500,00`, `−Rp492.500,00` | |
| CSV (`csv.js`) | string kanonik, tidak pernah format tampilan | `492500.00` |

**Penyesuaian utilitas Batch 2 yang diperlukan (Fase 3):**
1. `formatIDR(value)`: hapus spasi setelah `Rp`. Hasil: `Rp10.484.250,00`, `-Rp12,50`, `Rp0,00`.
2. Tambah opsi `{ symbol = true, signed = false }`: `symbol: false` menghasilkan `5.500,00`; `signed: true` menambah `+` untuk nilai positif. Angka nol tidak diberi tanda.
3. Perbarui `money.test.js` untuk format baru dan kasus opsi.
4. Perbarui contoh di `docs/batches/batch-02-utilities.md` dan FE guide salinan JS §11.2 (bagian `formatIDR`) agar tidak bertentangan.
5. Tidak ada perubahan pada `moneyToMinor`, `minorToMoney`, `parseMoneyInput` (aturan inputnya sudah diselaraskan dan dites pada 14 Des 2026: simbol `Rp` ditolak; lihat dokumen Batch 2 §8), `compareMoney`, atau `csv.js`. Perhitungan nominal dan logika bisnis tetap.

### 6.2 Waktu (keputusan C)

| Lapisan | Format | Contoh |
|---|---|---|
| Penyimpanan / API | instan UTC `…Z`; tanggal bisnis `YYYY-MM-DD` | `2026-12-10T07:06:00Z` |
| Tampilan | `D MMM YYYY, HH.mm WIB` | `10 Des 2026, 14.06 WIB` |
| Hanya jam | `HH.mm WIB` | `14.05 WIB` |
| Tanggal bisnis | `D MMM YYYY` (tanpa zona) | `1 Des 2026` |

**Penyesuaian utilitas Batch 2 yang diperlukan (Fase 3):**
1. `formatInstant` di `dates.js`: pemisah jam-menit `:` diganti `.`, dengan detik `14.06.45`.
2. Tambah `formatTime(value)` yang mengembalikan `HH.mm WIB` (dipakai kind `time`). Nama bulan Indonesia tetap ditulis di kode (tidak bergantung ICU).
3. Perbarui `dates.test.js` (nilai harapan `15.30` bukan `15:30`, dan kasus `formatTime`).
4. Zona waktu tetap `Asia/Jakarta`; `parseUtcInstant`, validasi, dan `formatBusinessDate` tidak berubah.

---

## 7. Spesifikasi SimulationBanner (keputusan D)

**Fungsi:** menyatakan terus-menerus bahwa semua saldo, harga, dan order adalah simulasi. Wajib tampil pada setiap layar pengguna, termasuk login, loading, galat, dan layar sempit (FE guide §1.2). **Referensi:** component set `Mode strip`, varian `Mode=Simulasi` **[F]**.

| Properti | Nilai |
|---|---|
| Tinggi | 36 (desktop). Pada layar sempit tinggi mengikuti isi dan teks membungkus, tidak dipotong |
| Lebar | penuh (1440 pada frame), isi sejajar kontainer 1280 |
| Isi | `#D6EC6A` |
| Teks | 13/18 Regular, `#18222E` (12,29:1) |
| Aksi | 13 Bold `#18222E`, bergaris bawah, di sebelah teks |
| Padding horizontal | mengikuti kontainer halaman (80 pada desktop **[S]**) |

**Wording (mengikuti prototype):**

| Varian | Teks | Aksi |
|---|---|---|
| `app` (area setelah login) | "Mode simulasi: semua saldo, harga, dan order memakai uang virtual." | "Apa bedanya dengan akun asli?" **[F]** |
| `public` (Masuk, Daftar) | "BIONS adalah tempat latihan: semua saldo, harga, dan order memakai uang virtual." **[S]**, tanpa aksi | |

Kalimat footer (di layout, bukan bagian banner): "BIONS adalah tempat latihan investasi. Semua saldo, harga, dan order adalah simulasi dan tidak terhubung ke bursa, broker, atau rekening bank." (area app) dan "BIONS adalah produk simulasi dari BNI Sekuritas. Tidak terhubung ke bursa, broker, atau rekening bank." (halaman Masuk) **[S]**.

**Props:** `variant` (`'app' | 'public'`, default `app`), `actionLabel`, `onAction` atau `actionHref` (aksi hanya dirender bila salah satunya ada), `className`.
**Aksesibilitas:** `role="note"` (bukan `alert`, tidak diumumkan berulang), tidak dapat ditutup, tidak disembunyikan di layar kecil.

**Batasan:**
- **Tidak** mengimplementasikan varian `Mode=Akun asli` (strip `#004B4C`, "Mode akun asli: order memakai dana sungguhan di RDN"). Varian itu menyatakan kemampuan yang tidak ada dan bertentangan dengan FE guide §1.2/§2.2 dan keputusan E.
- Aksi "Apa bedanya dengan akun asli?" tidak boleh membuka alur akun asli. Sampai halaman penjelasnya ada, aksi tidak dirender (tidak ada `onAction`), dan wording aksi harus tetap tidak mengklaim akun asli tersedia **[?]**.

---

## 8. Spesifikasi toggle "Akun asli" (keputusan E)

**Nama komponen:** `ModeSwitch` (disetujui; ditambahkan ke daftar Batch 3 pada Batch Plan karena keputusan E dan G). **Referensi:** component set `Mode switch` **[F]**.

| Properti | Nilai |
|---|---|
| Wadah | pil/kartu radius 12, isi `#F3F5F7`, tepi `#D9DEE3`, tinggi 54, padding 4 |
| Segmen | tinggi 44, radius 8, lebar mengikuti isi |
| Segmen "Simulasi" (aktif) | isi `#D6EC6A`, teks 14 Bold `#18222E`. **Implementasi:** `<span aria-current="true">`, bukan tombol, supaya tidak ada kontrol tanpa aksi di urutan tab |
| Segmen "Akun asli" | **nonaktif**: tanpa isi, teks 14 Regular `#5F6873` (5,17:1) |
| Indikasi | teks tampil: **"Akun asli (segera hadir)"** seperti Beranda **[S]** |

**Aturan:**
- Segmen "Akun asli" adalah `<button type="button" disabled>`. Tidak ada `onClick`, tidak ada prop untuk mengaktifkan, dan tidak ada transisi ke varian "Akun asli" (segmen `#004B4C` dan strip RDN tidak dibuat).
- Keterangan "(segera hadir)" adalah teks yang terlihat, bukan tooltip, supaya jelas tanpa hover dan terbaca oleh pembaca layar.
- Wadah memakai `role="group"` dengan nama aksesibel ("Mode akun"). Bila perlu informasi tambahan untuk pengguna keyboard, gunakan teks yang terhubung lewat `aria-describedby`, bukan menjadikan tombol nonaktif dapat difokus.
- Tidak ada pemanggilan backend, tidak ada state yang menyimpan pilihan mode.
- Layar Pasar pada prototype memperlihatkan "Akun asli" tanpa "(segera hadir)". Implementasi memakai satu perilaku saja: nonaktif dengan keterangan, di semua layar.

**Props:** `className` saja (opsional `label`). Komponen tidak menerima `mode` atau `onChange`.

**Status:** disetujui (keputusan G). Tombol "Akun asli" tetap disabled dengan keterangan "(segera hadir)" dan tanpa fungsi aktivasi atau integrasi backend.

---

## 9. Inventaris aset

Seluruh aset berada di `C:\Users\Athiya PH\Documents\ArtCraft\Agents\Figcraft\bions-assets\` dan tidak pernah diubah. Yang disalin ke FE-BIONS hanya aset yang dipakai (Batch 3: `icon-search.svg` dan `icon-info.svg` ke `public/assets/icons/`). Penyalinan ke FE-BIONS dilakukan bertahap, hanya untuk aset yang benar-benar dipakai pada batch yang sedang dikerjakan (Batch 3: hanya ikon `search` dan `info`; logo dan ilustrasi menunggu batch layout dan halaman).

### 9.1 Ikon (SVG asli tersedia)

`bions-assets/ikon-svg/` berisi **19 SVG 24×24**. Gaya: **garis (outline)**, tebal garis **1,75**, `stroke-linejoin: round`, tanpa isi. Warna garis ditulis tetap `#18222E`. [F, dibaca dari berkas SVG]

| Ikon | Fungsi | Dipakai oleh (Batch 3) |
|---|---|---|
| `icon-search` | pencarian | **SearchBar** |
| `icon-info` | informasi | **FormField** (galat), **MockDataBadge**, Notice |
| `icon-arrow-up`, `icon-arrow-down` | panah diagonal | belum dipakai di Batch 3 **[S: ▲ ▼ bukan ikon ini]** |
| `icon-chevron-down` | pemilih akun | batch layout |
| `icon-bell`, `icon-home`, `icon-market`, `icon-portfolio`, `icon-orders`, `icon-watchlist`, `icon-funds`, `icon-documents`, `icon-research`, `icon-community`, `icon-support`, `icon-settings`, `icon-logout`, `icon-plus` | navigasi dan aksi | batch layout dan fitur |

Catatan: panah ▲ ▼ pada harga adalah vektor isi penuh 10×8 di komponen `Change`, **bukan** `icon-arrow-up/down` (yang berupa panah diagonal bergaris). Panah ▲ ▼ dibuat sebagai SVG inline sederhana.
**Alasan teknis (diperbarui saat implementasi):** warna `#18222E` tertulis tetap di setiap berkas SVG, padahal ikon harus mengikuti warna teks. Berkas SVG **tidak diubah**: `Icon` memakai berkas asli sebagai CSS mask di atas `currentColor`. Berkas yang dipakai disalin tak berubah ke `FE-BIONS/public/assets/icons/` (Batch 3: `icon-search.svg`, `icon-info.svg`). Tidak ada `icons.js` dan tidak ada duplikasi path.

### 9.2 Logo (hanya PNG; tidak ada SVG ditemukan)

| Berkas | Format / dimensi | Fungsi | Dipakai oleh |
|---|---|---|---|
| `logo_bions_teal.png` | PNG RGBA, 790×309 | Logo header | Header publik dan app (batch layout) |
| `logo_bions_white.png` | PNG RGBA, 299×118 | Logo di latar gelap | Sidebar staf (di luar Batch 3) |
| `logo_bnisek_white.png` | PNG RGBA, 83×40 | Logo BNI Sekuritas | Sidebar staf (di luar Batch 3) |
| `logo_bni.png`, `logo_wondr.png` | PNG, 241×70 dan 546×174 | Referensi | Tidak dipakai di UI |

PNG logo diterima sesuai keputusan F. SVG belum tersedia, jadi diminta bila memungkinkan **[?]**.

### 9.3 Ilustrasi (hanya PNG; bitmap, bukan vektor)

| Kelompok | Lokasi | Jumlah | Dimensi contoh | Fungsi |
|---|---|---|---|---|
| Per elemen HD | `ilustrasi-hd/atoms`, `molecules`, `organisms` | 21 + 9 + 20 | mis. `pria-kacamata-menunjuk.png` 1532×1408 RGBA | Dekorasi hero dan kartu |
| Per elemen versi kecil | `ilustrasi/…` | 50 | mis. 363×352 | Cadangan resolusi rendah |
| Folder datar | `Asset Ilustrasi/` | 50 | sama dengan HD | Duplikat HD |
| Adegan gabungan | `ilustrasi-adegan/` | 14 | mis. 1600×1022 | Kandidat hero, belum terpasang |
| Ekspor tampil di desain | `ilustrasi-figcraft/` | 12 | mis. `masuk-panel.png` 1472×1424 | Hero yang sudah dipasang |

- Dipakai oleh: halaman Masuk, Beranda, Pasar, Detail saham, Order, Portofolio, Riset, Komunitas, dan Simulasi/akun asli (pemetaan rinci di `hd-map.json` dan catatan lama §6). **Tidak ada komponen Batch 3 yang bergantung pada ilustrasi.** Penggunaan terjadi pada batch halaman.
- PNG berkanal alfa (RGBA), jadi transparansi terjaga. Versi HD adalah pembesaran 4× dari bitmap 300–700 px, bukan resolusi asli. Sumber vektor diminta untuk produksi **[?]**.
- Tidak ada penggantian dengan emoji atau ilustrasi generik.
- **Keputusan I (WebP):**
  - Ilustrasi raster di frontend memakai **WebP berkanal alfa** (transparansi dipertahankan). PNG asli di FigCraft tidak diubah dan tidak dihapus; WebP adalah salinan.
  - Konversi bertahap per batch halaman, hanya untuk ilustrasi yang dipakai halaman itu. Tidak ada konversi massal pada Batch 3.
  - Resolusi sesuai kebutuhan tampilan: lebar WebP sekitar 2× lebar tampil di desktop (untuk layar 2×) dan tidak melebihi sumber. Catatan uji FigCraft: WebP kualitas 90 menurunkan total 50 berkas dari sekitar 64 MB menjadi sekitar 4 MB; kualitas dipilih per aset dan diperiksa visual (tidak ada halo di tepi transparan, warna tidak bergeser) sebelum dipakai.
  - Alat konversi (mis. `sharp` atau `cwebp`) diputuskan saat konversi pertama; bila memerlukan dependensi, itu dev dependency yang dicatat. Skrip konversi dan lokasi keluaran (`src/assets/illustrations/`) dicatat di dokumen batch terkait.
  - Tag `<img>` memakai `width` dan `height` eksplisit, `loading="lazy"` untuk yang di bawah lipatan, dan `alt=""` untuk ilustrasi dekoratif.
  - Ikon dan logo **SVG** tidak dikonversi ke WebP. Logo yang hanya tersedia PNG (§9.2) tetap PNG sampai SVG resmi tersedia.
- **Bobot berkas (latar belakang):** 50 ilustrasi PNG berukuran total sekitar 64 MB (rata-rata 1,3 MB, terbesar 3,2 MB) menurut catatan FigCraft. Bobot ini tidak masuk akal untuk dikirim ke browser apa adanya. Keputusan F mengizinkan PNG untuk implementasi awal. Karena tidak ada ilustrasi yang dipakai komponen Batch 3, konversi dilakukan di batch halaman pertama yang memakainya (keputusan I).

### 9.4 Gambar dan referensi

| Berkas | Dimensi | Fungsi |
|---|---|---|
| `bions-asli-login.png`, `bions-asli-beranda.png` | 2560×1352, 2560×1312 | Tangkapan BIONS asli, contoh pada alur "masuk lewat BIONS" (usulan) |
| `ref1–5.jpg`, `deck_*.jpg`, `deck_illus_iso.png` | — | Moodboard aplikasi lain. **Bukan aset UI** |
| `png/` (28 screenshot) | — | Acuan visual untuk verifikasi, tidak dikirim ke build |

### 9.5 Aset dekoratif

`kilau`, `kilau-kecil`, `daun-*`, `hati`, `bohlam`, `pesawat-kertas`, bentuk geometris di hero Masuk (lingkaran, titik). Semuanya bagian ilustrasi PNG atau dekorasi bentuk di layar halaman, bukan komponen Batch 3.

### 9.6 Font

Verdana dipakai sebagai font sistem, tidak ada berkas font yang dimuat. Tidak ada `woff`/`ttf` di folder referensi.

---

## 10. Pemetaan desain FigCraft ke komponen React

| Elemen FigCraft | Komponen | Lokasi file (Fase 3) | Batch | Catatan |
|---|---|---|---|---|
| `Button` (11 varian) | `Button` | `src/components/atoms/Button.jsx` | 3 | |
| frame `input` | `TextInput` | `src/components/atoms/TextInput.jsx` | 3 | |
| `Badge` (7 nada) | `StatusBadge` | `src/components/atoms/StatusBadge.jsx` | 3 | |
| `Display/Amount`, `Amount/Secondary` | `MoneyText` | `src/components/atoms/MoneyText.jsx` | 3 | Memakai `formatIDR` |
| teks waktu pada layar | `Timestamp` | `src/components/atoms/Timestamp.jsx` | 3 | Memakai `dates.js` |
| varian Button Loading (spinner) | `Spinner` | `src/components/atoms/Spinner.jsx` | 3 | |
| label + input + pesan | `FormField` | `src/components/molecules/FormField.jsx` | 3 | |
| kolom pencarian pil | `SearchBar` | `src/components/molecules/SearchBar.jsx` | 3 | |
| header kartu Detail saham | `QuoteSummary` | `src/components/molecules/QuoteSummary.jsx` | 3 | |
| `Mode strip` (Simulasi) | `SimulationBanner` | `src/components/organisms/SimulationBanner.jsx` | 3 | |
| (tidak ada di desain) | `MockDataBadge` | `src/components/atoms/MockDataBadge.jsx` | 3 (disetujui) | Disusun dari token |
| `Mode switch` | `ModeSwitch` | `src/components/molecules/ModeSwitch.jsx` | 3 (disetujui) | Akun asli nonaktif |
| Ikon 19 | `Icon` | `src/components/atoms/Icon.jsx` (+ `public/assets/icons/*.svg`) | 3 | §5.12 (disetujui, diimplementasikan) |
| `Change` (Naik/Turun/Tetap) | `PriceChange` | `src/components/molecules/PriceChange.jsx` | belum | Dibahas di §12 |
| `Notice` | `Notice` | `src/components/molecules/Notice.jsx` | belum | Data basi/Info |
| `Range tab`, `Top nav item`, `Chip pilar`, `Nav item` | `RangeTabs`, `TopNavItem`, `PillarChip`, `SidebarItem` | — | batch layout/fitur | |
| Kartu radius 24, dialog | `Card`, `Dialog` | — | batch berikut | |

Struktur folder mengikuti FE guide §4.2: komponen yang dipakai ulang di `src/components/`. Setiap komponen punya berkas `*.test.jsx` di sebelahnya.

**Pengelompokan Atomic Design (diterapkan):**

| Tingkat | Folder | Isi sekarang | Aturan |
|---|---|---|---|
| Atoms | `src/components/atoms/` | Button, TextInput, StatusBadge, MoneyText, Timestamp, Spinner, Icon, MockDataBadge | Satu tujuan; tidak mengimpor molecule atau organism. Boleh memakai atom lain sebagai glif (Icon, Spinner). |
| Molecules | `src/components/molecules/` | FormField, SearchBar, QuoteSummary, ModeSwitch | Gabungan atom dengan satu tugas; tidak mengimpor organism. |
| Organisms | `src/components/organisms/` | SimulationBanner | Wilayah halaman yang lebih besar. Organism fitur (OrderTicket, HoldingsTable, dll.) menyusul. |
| Layouts | `src/app/layouts/` | (kosong; Batch 7) | PublicLayout, CustomerLayout, StaffLayout (FE guide §4.2). |
| Pages | `src/features/*` | (belum ada) | Halaman tinggal di dalam fitur masing-masing. |

Catatan klasifikasi: `MockDataBadge` dikelompokkan sebagai atom karena berupa lencana, sama seperti `StatusBadge`. `SimulationBanner` di organisms karena menjadi wilayah selebar halaman di bawah header. Keduanya bisa dipindah bila Anda memilih pengelompokan lain. Impor dari luar folder memakai barrel (`src/components/index.js`).

---

## 11. Catatan implementasi

1. **Urutan kerja Fase 3 yang disarankan:** (a) token `@theme` dan CSS dasar; (b) penyesuaian utilitas `money.js` dan `dates.js` beserta tes; (c) Spinner, Button, StatusBadge; (d) TextInput, FormField, SearchBar; (e) MoneyText, Timestamp, QuoteSummary; (f) SimulationBanner, ModeSwitch, MockDataBadge; (g) ikon dan SVG; (h) dokumen batch (`docs/batches/batch-03-design-system.md`).
2. **Pengujian komponen** memeriksa perilaku dan aksesibilitas (peran, label, fokus, nonaktif), bukan kelas Tailwind (Implementation Guide: jangan mengunci class). Kasus wajib: `MoneyText` dengan `null`/`"0.00"`/negatif/nilai besar/invalid; `Timestamp` dengan pergantian hari WIB, `null`, invalid; `Button` loading dan disabled tidak memanggil handler; `ModeSwitch` tidak mengubah apa pun saat diklik; `SimulationBanner` tampil di setiap varian.
3. **Kriteria selesai batch** (batch plan): target sentuh ≥ 44 px, fokus terlihat, status bukan hanya warna, tes hijau. Pemeriksaan kontras manual untuk semua pasangan warna di §2 dan pada tabel badge.
4. **Tidak ada dependensi baru** yang diperkirakan, kecuali penanganan SVG (§9.1). Pustaka ikon pihak ketiga tidak dipakai; ikon berasal dari desain.
5. **Verdana di platform non-Windows/macOS:** tampilan berbeda; catat di README dan uji visual.
6. **Satu pemetaan status:** label dan nada status order ada di satu modul bersama (FE guide §5.1), dibuat di batch order, bukan di komponen.
7. **Uang dan waktu hanya melalui utilitas.** Tidak ada format uang atau tanggal tertulis langsung di komponen.
8. **Responsif:** lihat §4.6. Bentuk di bawah desktop mengikuti prinsip FE guide, bukan desain. Pengujian manual di browser pada 375, 768, 1280, dan 1440 dicatat di dokumen batch.
9. **Sinkronisasi dokumen (keputusan L), dikerjakan sebelum Fase 3:** FE guide salinan di `docs/` menjadi v1.3.1-JS (§1.2, §5.1, §11.2, §11.4, riwayat revisi); Batch Plan (Batch 3 dan pertanyaan tertunda); `docs/batches/batch-02-utilities.md` (catatan perubahan terjadwal); `docs/batches/batch-03-design-system.md` (baru) dan indeks batch. Dokumen referensi asli tidak diubah. Setelah Fase 3, contoh di dokumen Batch 2 dan FE guide §11.2 diverifikasi ulang terhadap kode.
10. **Mode mock:** `MockDataBadge` dan `SimulationBanner` adalah dua hal berbeda dan tidak boleh digabung.

---

## 12. Konflik, risiko, dan hal yang masih perlu klarifikasi

### 12.1 Konsistensi antar sumber

| Sumber dibandingkan | Temuan | Penyelesaian |
|---|---|---|
| FE guide §11.2 (`Rp 10.484.250,00`, berspasi) vs prototype dan keputusan B | Berbeda | Keputusan B berlaku. FE guide salinan sudah diperbarui (v1.3.1-JS); `formatIDR` disesuaikan di Fase 3 (§6.1). |
| `dates.js` Batch 2 (`15:30`) vs prototype dan keputusan C | Berbeda | Keputusan C berlaku. `formatInstant` disesuaikan (§6.2). |
| FE guide §1.2 (label "Simulasi — menggunakan uang virtual") vs prototype | Wording berbeda, makna sama | Keputusan D berlaku. Wording prototype dipakai. Makna wajib tetap: uang virtual, bukan transaksi nyata. |
| FE guide §5.1 (token `bions-*`, warna `#006885`) vs FigCraft | Berbeda | Keputusan A berlaku. Salinan FE guide sudah diperbarui di §5.1 (v1.3.1-JS); dokumen asli tidak diubah. |
| Batch plan (daftar komponen Batch 3) vs keputusan E dan prototype | `ModeSwitch` dan `Icon` tidak tercantum di batch plan | Ditambahkan (§5.12, §8). Batch Plan sudah diperbarui. |
| Batch plan: `MockDataBadge` | Tidak ada di FigCraft | Disusun dari token (§5.11), disetujui (keputusan G). |
| Implementation Guide (Work Sans/Inter) vs Verdana | Berbeda | Verdana berlaku (FE guide §5.1, desain, batch plan). |

### 12.2 Status klarifikasi

**Sudah diputuskan pengguna** (tidak terbuka lagi): token secondary dan komponen di luar desain (G, H); MockDataBadge, ModeSwitch (G); state input (H); format ilustrasi (I); responsif (J); tanda minus dan bayangan kartu (K); sinkronisasi dokumen (L); komponen Icon (M).

**Asumsi yang diterima karena spesifikasi utama disetujui** (diverifikasi saat Fase 3, tidak menghalangi):
1. Tebal tepi default input dan tombol Secondary: 1 px (hanya warna yang tersimpan di berkas desain).
2. ~~Ukuran avatar simbol dan teks nama simbol pada QuoteSummary~~ **Terverifikasi dari FigCraft pada review Fase 4:** avatar 56, radius 12, huruf Bold 23; nama simbol Bold 23/32.
3. Tidak ada token "secondary": tombol Secondary memakai putih dengan tepi `#5F6873`.
4. Aksi "Apa bedanya dengan akun asli?" pada SimulationBanner tidak dirender sampai ada halaman penjelas; wording aksinya tidak boleh mengklaim akun asli tersedia.
5. Ukuran Spinner `md`/`lg`, kecepatan putar, dan nilai responsif §4.6 diturunkan, bukan dari desain.
6. Ukuran 18 px, 15 px Regular, dan 16 px yang dipakai desain tanpa style resmi dipetakan ke style terdekat.

**Ditunda, bukan konflik:**
7. Format persen (`+2,80%`) dan komponen `PriceChange`: batch pasar. Sumber data persen `NOT DOCUMENTED`.
8. Tampilan bahasa Inggris (tombol ID | EN): belum didesain; sebelum Batch 7.
9. Sumber vektor logo dan ilustrasi: diminta bila tersedia; PNG/WebP dipakai sementara.
10. Versi prototype acuan akhir (`Prototype.html` vs `Visual Enhancement.html`): tidak ada konflik pada berkas `.figcraft` dan PNG yang dianalisis; kedua HTML tidak diurai. Dibahas pada Batch 7.
11. Contoh dan tes utilitas Batch 2 diperbarui bersama perubahan format di Fase 3.

**Konflik spesifikasi yang belum selesai: tidak ada.**

### 12.3 Potensi kendala implementasi

- **SVG sebagai komponen** memerlukan alat transformasi (plugin Vite atau impor mentah) dan mungkin satu dependensi dev. Alternatif tanpa dependensi: komponen `Icon` berisi path hasil salinan SVG.
- **Menimpa radius bawaan Tailwind** (`sm/md/lg`) dapat mengubah tampilan jika ada kelas bawaan yang dipakai di tempat lain. Saat ini belum ada kode lain yang memakainya.
- **Cincin fokus 3 px di luar** bisa terpotong oleh `overflow: hidden` pada wadah induk. Perlu diperiksa pada kartu dan tabel.
- **Verdana** menghasilkan lebar teks berbeda di platform lain; elemen berukuran tetap (badge, tombol) harus tetap lentur.
- **Kontras:** kombinasi di luar tabel (mis. `#5F6873` di atas lime 4,33:1) gagal; aturan dipasang di §2.
- **Tes zona waktu:** tes `Timestamp` tidak boleh bergantung pada zona mesin; gunakan nilai tetap seperti di tes Batch 2.
