# Batch 9 — Beranda Customer (Dashboard)

**Status:** APPROVED FOR FRONTEND SCOPE (9a, 9b, 9c, Final Closeout) | **Tanggal:** dipulihkan 2026-12-16; tanggal tiap sub-batch tidak tercatat | **Acuan:** BIONS-Frontend-Batch-Plan.md, FE guide, FigCraft s14, `backend-dependencies.md` §5a (DASH-01..22)

Integrasi backend **DEFERRED** (backend nyata NOT EXECUTED / BLOCKED). Account Selector **DEFERRED** (DASH-12). Batch 9 belum production-ready.

> **Catatan pemulihan (2026-12-16):** bagian bertajuk "Batch …" di bawah ini dipindahkan APA ADANYA dari `batch-08-auth-session.md` (tempat catatan ini semula salah ditaruh). Isinya tidak diedit; bagian di atasnya adalah ringkasan hasil verifikasi source dan test aktual pada tanggal pemulihan.

## 1. Tujuan
Menampilkan Beranda Customer (`/app`) sesuai FigCraft s14, lalu menghubungkannya ke data layer frontend (dijawab MSW pada mode mock), lalu mengeraskan keamanan konteks akun/run, state, integritas angka, dan responsif.

## 2. Ringkasan sub-batch
| Sub-batch | Isi | Status |
|---|---|---|
| 9a | Implementasi visual (Hero, Ekuitas, Indeks, Posisi, Order terbaru, tiga kartu langkah, Riset, Komunitas), fixture presentasi | APPROVED |
| 9b | Data layer: service GET-only, read hooks, MSW, state per kartu, data mengikuti sesi; fixture 9a dihapus | APPROVED |
| 9c | Keamanan konteks akun/run (4 bug diperbaiki), state, integritas angka, aksesibilitas, visual | APPROVED |
| Final Closeout | Pemeriksaan 11 elemen "text clipping" di 320 px (11 false positive `sr-only`) + satu overflow nyata pada angka ekuitas, diperbaiki | APPROVED FOR FRONTEND SCOPE |

## 3. Arsitektur dashboard (diverifikasi terhadap source aktual)
`DashboardRoute` (`src/app/pages`) → `useDashboardData` (`src/features/dashboard`) → `dashboardApi` (`src/services/dashboardApi.js`, GET-only di atas `readTransport.js`) → normalizer `src/utils/dashboardContract.js` → `dashboardModel.js` (view model) → kartu presentasi (`DashboardHero`, `EquityCard`, `IndexCard`, `PositionsCard`, `RecentOrdersCard`, `ResearchCard`, `CommunityCard`, `NextStepCards`; kartu tidak mengimpor service, store, router, atau mock). Link lewat `DashboardLink`/`dashboardLinks.js` (router hanya di `src/app`). Sembilan pembacaan independen lewat `useReadResource`; pembacaan per-akun menunggu akun/run dari `GET /accounts` yang diserahkan ke `useWorkspaceStore` (`hooks/syncWorkspaceAccounts.js`). Rincian lengkap di lampiran (Batch 9b).

## 4. Pemetaan sumber data
Dua puluh dua entri DASH-01..22 di `backend-dependencies.md` §5a. Ringkas: akun/run (`GET /accounts`), ekuitas dan kas (`performance`, `cash`), posisi (`positions`, `performance.holdings`, `GET /instruments` untuk lot), order terbaru (`GET /orders`), indeks (`GET /market/indices`), riset (`GET /research`), komunitas (`GET /feed`). **CONTRACT PENDING:** grafik indeks harian (DASH-06) dan enam statistik pasar (DASH-07). Tidak ada endpoint `/dashboard`.

## 5. Keselamatan konteks
Dua bug nyata di 9c diperbaiki dengan test regresi (runtuh saat tanpa akun; "memuat" tanpa akhir tanpa run) plus hero mengikuti run terpilih dan "Coba lagi" tidak mengirim request ganda. Konteks = generation auth + akun + run; jawaban konteks lama tidak pernah tampil. Test: `dashboardContext.integration.test.jsx`, `dashboardData.integration.test.jsx`. Perbaikan lintas-batch terkait: `syncWorkspaceAccounts.js` (dari 10d, memakai generation auth) juga dipakai `useDashboardData`.

## 6. Integritas keuangan
`null` tidak pernah menjadi nol; komposisi kas/saham hanya bila sah (0–100%); identitas kontrak `totalEquity`/`netProfitLoss` diperiksa; aritmetika indeks bilangan bulat; harga holding lama ditandai; "Modal bersih run" menggantikan "Modal awal" (DASH-13, DASH-17, DASH-20, DASH-21).

## 7. Perbaikan responsif
Overflow 390 px (teks `sr-only` di tabel), target sentuh 22 → 44 px (tautan riset), overflow 320 px pada angka ekuitas (`max-[359px]:text-[22px]`), perbandingan `clientWidth` (bukan `innerWidth`). Tabel posisi bergulir di region fokus-able.

## 8. Hasil test
- **REPORTED** — Angka yang dicatat pada saat batch (bagian lampiran): lihat "Pengujian" tiap sub-batch; jumlah suite penuh per batch tidak dicatat di dokumen sumber untuk Batch 9.
- **VERIFIED — dijalankan ulang saat pemulihan (2026-12-16):** `npx vitest run src/features/dashboard` → 6 file, 123 test lulus (file: `DashboardPage.test.jsx`, `dashboard.architecture.test.js`, `dashboardContext.integration.test.jsx`, `dashboardData.integration.test.jsx`, `dashboardFormat.test.js`, `dashboardModel.test.js`). Test terkait di luar folder: `dashboardRoute.test.jsx`, `dashboardApi.test.js`, `dashboardContract.test.js`. Full suite tidak dijalankan ulang untuk tugas dokumentasi ini.
- Satu flake belum terjelaskan: "every card shows what the mock API answered" (dashboardData.integration, 1x pada sesi 11b, tidak direproduksi). Lihat F-17 di `findings-audit.md`.

## 9. Scope yang ditunda (DEFERRED)
Account Selector / pindah akun (DASH-12); Asisten riset AI (DASH-11); rentang grafik 3 bln/6 bln/1 thn (`disabled`, butuh DASH-06); kontrol refresh/polling Beranda (stale belum dapat dipicu dari UI, DASH-19); strip Pantauan di layout dikerjakan kemudian di 10d (DASH-10).

## 10. Ketergantungan backend
`backend-dependencies.md` §5a: DASH-01..22 (CONNECTED hanya pada MOCK; backend NOT VERIFIED). Integrasi backend DEFERRED. Temuan dan next action: `findings-audit.md`.

## 11. Belum diuji
Screen reader nyata, kontras otomatis seluruh halaman, WCAG penuh, backend nyata.

---

# Lampiran — catatan historis per sub-batch (dipindahkan dari batch-08-auth-session.md, tidak diedit)

## Batch 9a - APPROVED

Beranda Customer (`/app`) secara visual mengikuti FigCraft. Batch 9 secara keseluruhan belum disetujui. Tidak ada integrasi API, endpoint baru, atau perubahan autentikasi.

### Pemetaan FigCraft
Frame referensi: **s14** "Beranda · Desktop 1440 · Nav atas" (1440×2509, PNG 2×). Pembanding lain: s15 (menu akun, sudah di 8f), s44 (notifikasi, di luar scope), s51 (Simulasi dan akun asli, rute sudah ada). Prototype berbasis tangkapan layar dan hotspot, jadi pemetaan dilakukan dengan mengukur tangkapan (posisi, ukuran, warna) dan hotspot; tidak ada DOM/CSS yang disalin.

| Elemen di s14 | Implementasi | Sumber |
|---|---|---|
| Header, navigasi, mode switch, lonceng, avatar, strip "Mode simulasi", strip "Pantauan", footer | `CustomerLayout` yang ada (tidak diubah) | komponen yang ada |
| Hero lime: "Beranda", sapaan, kotak akun, ilustrasi | `DashboardHero` | baru; `beranda-hero.webp` dari `ilustrasi-figcraft/beranda-1.png` |
| Kartu Total ekuitas (480): jumlah, laba, komposisi, daya beli, modal, tombol | `EquityCard` | baru; `MoneyText`, `Panel` |
| Kartu Indeks komposit (776): rentang, level, notice, grafik, naik/turun | `IndexCard`, `IndexChart` | baru; `StaleNotice` yang ada |
| Posisi saham (776) + Order terbaru (480) | `PositionsCard`, `RecentOrdersCard` | baru; `MoneyText`, `StatusBadge`, `Timestamp`, `EmptyState` yang ada |
| Tiga kartu bergambar | `NextStepCards` | baru; `beranda-pelajari/latih-order/evaluasi.webp` dari `beranda-2..4.png` |
| Riset terbaru (480) + Diskusi komunitas (776) | `ResearchCard`, `CommunityCard` | baru |

Hotspot s14 yang diimplementasikan (semua rute sudah ada): Tambah dana virtual (s23, `/app/funding`), Jelajahi pasar dan Buka Pasar (s16), Lihat portofolio dan Buka Portofolio (s22), Semua order (s21), Buka Riset dan Semua riset (s25), item riset (s26, `/app/research/:id`), Buka komunitas (s27), isi postingan (s28, `/app/community/posts/:id`), Apa bedanya dengan akun asli (s51, layout). Hotspot yang tidak diimplementasikan: baris "Asisten riset AI" (s47; fitur belum ada, ditampilkan sebagai teks "Segera hadir"), lonceng dan avatar (layout, sudah ada). Prototype hanya menautkan item pertama riset dan postingan; kedua item dibuat tautan agar konsisten (catatan).

### Data
`dashboardFixture.js` memuat data presentasi berlabel mock (angka dari s14; id numerik karena rute hanya menerima id bilangan bulat positif). Hanya `DashboardPreview` yang mengimpornya, dan hanya lewat `import()` di balik kondisi dev server mode mock (kondisi yang sama dengan `main.jsx`), sehingga tidak ada di build. Di luar mode mock halaman menampilkan hero dan "Ringkasan akun belum tersedia". Rincian dependensi backend: `docs/backend-dependencies.md` bagian 5a (DASH-01..12).

### Komponen
Dipakai ulang: `MoneyText`, `StatusBadge`, `Timestamp`, `StaleNotice`, `EmptyState`, `UnavailableState`, `LoadingState`. Baru (semua di `src/features/dashboard`): `DashboardPage` dan 8 kartu, `Panel` (kartu, tag pilar, judul kartu), `DashboardLink` (tautan lewat context karena router hanya di `src/app`), `dashboardFormat` (format indeks dan persen), `dashboardFixture`. Route: `src/app/pages/DashboardRoute.jsx`. Token baru (aditif): `surface-lime/lavender/peach/butter` (warna permukaan ilustrasi yang diukur dari s14; FigCraft tidak punya variabel). Aset baru: 4 WebP dari ilustrasi FigCraft asli (PNG asli tidak diubah). Layout global tidak diubah.

### Interaksi yang ditunda
- Rentang grafik 3 bln, 6 bln, 1 thn: digambar tetapi `disabled` (hanya data satu bulan).
- Kotak akun: informasi saja, tanpa chevron (hanya satu akun).
- Asisten riset AI: teks "Segera hadir", bukan tautan.
- Strip "Pantauan" dengan harga saham dan sakelar ID/EN: bagian layout, bukan 9a.
- Tidak ada order atau transaksi.

### Responsif dan aksesibilitas
- 1440/1455 px, 1280 px: tiga baris kartu dua kolom (480 dan 776 pada 1440); 768 px dan di bawah: satu kolom; hero menyembunyikan ilustrasi di bawah `md`; tabel posisi bergulir di dalam kartunya. Terukur di browser mock: tanpa overflow horizontal di 320, 390, 768, 1280, 1455 px (satu overflow ditemukan di 390 px, yaitu teks `sr-only` di dalam tabel lolos dari pembungkus, dan diperbaiki dengan `relative` pada pembungkus).
- Satu `h1`, `h2` per kartu, `h3` untuk judul kartu bergambar; tabel dengan caption, `scope`, header; grafik `role="img"` dengan ringkasan; semua gambar dekoratif `alt=""`; status dan arah selalu dengan kata ("naik", "Terisi sebagian"), bukan warna saja; semua tautan dan tombol elemen asli dengan tinggi sentuh 44 px (diukur di 390 px: tidak ada kontrol aktif di bawah 44 px).
- Kontras token baru diuji (`ink` dan `ink-2` pada `surface-lime`).

### Perbandingan visual (browser mock, 1455 px; tangkapan s14 vs tangkapan layar; dibandingkan secara terukur dan dilihat, bukan pixel-perfect)
| Elemen | FigCraft | Implementasi | Status |
|---|---|---|---|
| Hero (posisi, tinggi, radius, warna, ilustrasi) | y 192, 300 px, #eaefb8, radius sekitar 36 | y 192, 300 px, token lime, radius 36 | MATCH |
| Kartu ekuitas: urutan dan posisi isi | label 41, jumlah 83, komposisi 191, Kas 245, Run 473 | 43, 82, 193, 245, 477 | MATCH (selisih ≤ 4 px) |
| Tinggi baris 1 | 755 px | 737 px | ACCEPTABLE (tinggi mengikuti isi, −18 px) |
| Grafik (garis, area, 5 garis grid, label kanan, titik terakhir, label tanggal) | 254 px tinggi | 254 px; label 30 Jan, 6 Feb, 13 Feb, 20 Feb, 2 Mar | MATCH |
| Posisi saham, Order terbaru, tiga kartu bergambar, Riset, Komunitas | lihat s14 | struktur dan teks sama; baris order 86 px (FigCraft 87) | MATCH / ACCEPTABLE |
| Tinggi baris 2 dan 4 | 372 dan 321 | 384 dan 336 | ACCEPTABLE (mengikuti isi) |
| Tinggi halaman | 2509 | sekitar 2519 (termasuk baris badge "Data contoh" dev dari layout) | ACCEPTABLE |
| Tab rentang | tinggi 40 | 44 (target sentuh) | ACCEPTABLE RESPONSIVE ADAPTATION |
| Kotak akun | ada chevron | tanpa chevron | VISUAL GAP (disengaja; satu akun) |
| Strip Pantauan berisi harga, sakelar ID/EN | ada | kerangka layout (belum ada data) | OUT OF SCOPE (layout) |
| Mobile 390/320 | tidak ada di prototype | satu kolom, hierarki sama | ACCEPTABLE RESPONSIVE ADAPTATION |

Titik-titik data grafik dibaca dari garis di s14 dan dibulatkan; hasilnya data contoh, bukan data pasar.

### Pengujian
Test baru: `dashboardFormat.test.js`, `DashboardPage.test.jsx`, `dashboard.architecture.test.js`, `dashboardRoute.test.jsx` (jsdom; guard, peran, link router, tanpa request, tanpa token, mode non-mock). Test arsitektur lama "hanya layar login yang ada; belum ada dashboard" diperbarui menjadi "login dan Beranda 9a" (bukan dilemahkan). Test production isolation menjaga bahwa build tidak berisi data contoh.

## Batch 9b - APPROVED

Beranda Customer terhubung ke data layer frontend. Tampilan 9a dipertahankan. Batch 9 secara keseluruhan belum disetujui. Backend nyata tidak dijalankan; "terhubung" berarti dijawab oleh MSW pada mode mock.

### Pemetaan sumber data
| Komponen | Data | Endpoint OpenAPI | MSW | Keputusan |
|---|---|---|---|---|
| DashboardHero | akun dan run aktif | `GET /accounts` | ada | Terhubung (nama akun dan run; sapaan tanpa nama karena profil tidak punya nama tampilan) |
| EquityCard | ekuitas, laba, kas, nilai saham, daya beli | `GET .../performance`, `GET .../cash` | ada | Terhubung; "Modal awal" diganti "Modal bersih" (DASH-13) |
| IndexCard | level, perubahan, basi | `GET /market/indices` | **baru** | Terhubung sebagian |
| Grafik indeks | riwayat harian | tidak ada | n/a | **CONTRACT PENDING**: area "belum tersedia", tidak ada grafik |
| Naik/Turun/Tetap, volume, nilai, frekuensi | statistik pasar | tidak ada | n/a | **CONTRACT PENDING**: "Belum tersedia" |
| PositionsCard | posisi + valuasi + lot | `GET .../positions`, `performance.holdings`, `GET /instruments` | ada | Terhubung |
| RecentOrdersCard | order terbaru | `GET /orders` | ada | Terhubung |
| ResearchCard | riset terbaru | `GET /research` | **baru** | Terhubung |
| CommunityCard | diskusi | `GET /feed` | **baru** | Terhubung |
| NextStepCards | navigasi | tidak ada | n/a | Tetap statis |

### Arsitektur
- **Pemisahan:** route (`DashboardRoute`) memulai pembacaan lewat hook `useDashboardData`; service `dashboardApi` (hanya GET) memanggil endpoint dan memeriksa bentuk jawaban lewat `utils/dashboardContract.js`; `dashboardModel.js` membentuk view model; komponen kartu hanya menerima props dan tidak tahu service, store, router, atau mock (dijaga test arsitektur).
- **Transport:** `services/readTransport.js` menyempit `getAuthTransport()` (Bearer, satu refresh pada TOKEN_EXPIRED, satu replay GET) menjadi objek `{ get }`. File ini file kedua selain `authActions.js` yang boleh mengimpor `authServices.js` (test arsitektur 8c-4 diperbarui, bukan dilemahkan). Tidak ada HTTP client baru, library baru, atau store bisnis baru.
- **Agregasi:** sembilan pembacaan independen lewat `useReadResource` yang sudah ada. Pembacaan per-akun (performance, cash, positions, orders) menunggu akun dan run dari `GET /accounts` yang diserahkan ke `useWorkspaceStore` (yang sudah menyimpan pilihan akun dan run, bukan data). Satu pembacaan gagal tidak menjatuhkan kartu lain; tidak ada fallback ke data akun lama.
- **Siklus request:** mulai saat mount; dibatalkan saat context berubah atau unmount; jawaban dari context lama tidak ditampilkan bahkan untuk satu render; tidak ada retry otomatis; "Coba lagi" meminta satu kali. Di dev, React StrictMode memulai dan membatalkan tiap pembacaan sekali sebelum yang sebenarnya (terlihat sebagai request dibatalkan di browser); di produksi tidak.
- **Sesi dan generation:** context = generation auth (dan akun/run untuk pembacaan per-akun). Sesi berakhir: layout dan semua pembacaan hilang, request dibatalkan, tidak ada request lanjutan. Sesi diganti di layar yang sama (generation berubah): jawaban lama tidak pernah tampil dan pembacaan diulang dengan token baru. Jawaban 401 `SESSION_EXPIRED` mengakhiri sesi lewat kebijakan yang ada (dialog sesi berakhir).
- **State per kartu:** loading ("Memuat…", kartu tetap berjudul, `aria-busy`), error (kalimat aman, tanpa teks server, kode rujukan bila ada, satu tombol "Coba lagi"), empty (kalimat sendiri, tanpa baris nol), stale (data tetap dengan `StaleNotice`; belum dapat dipicu dari UI sampai ada kontrol refresh atau polling, hanya diuji di tingkat komponen), nilai `null` ("Belum tersedia", tidak pernah nol).
- **Mock:** `src/mocks` bertambah `data/indices.js`, `research.js`, `community.js`, handler `market/indices`, `research`, `feed`, dan domain skenario `research`, `community`. Fixture presentasi 9a (`dashboardFixture.js`, `DashboardPreview.jsx`) dihapus; tidak ada impor fixture di komponen. Build produksi tidak berisi data mock (isolation test diperluas: `SIMCOMP`, `Nadia P.`, `Tim Riset BIONS`).
- **Visual:** layout, token, ilustrasi, dan responsif 9a tidak diubah. Perubahan yang diperlukan oleh bentuk data: area grafik menjadi kotak "belum tersedia", enam statistik pasar menjadi "Belum tersedia", dua baris ringkasan run (Modal bersih, Laba/rugi terealisasi), rentang grafik semuanya `disabled`, sapaan tanpa nama. `IndexChart` dan helper grafik dihapus (tidak ada data untuk digambar; akan dibuat lagi setelah DASH-06).

### Yang ditunda
Akun chevron, strip Pantauan, rentang 3 bln/6 bln/1 thn, grafik indeks (DASH-06), statistik pasar (DASH-07), polling atau kontrol refresh (stale belum dapat dipicu), polesan visual rinci (9c).

### Pengujian
Test baru: `dashboardContract.test.js`, `dashboardApi.test.js`, `dashboardModel.test.js`, `DashboardPage.test.jsx` (state per kartu), `dashboardData.integration.test.jsx` (13 test dengan route, guard, store, hook, transport, MSW: endpoint tepat sekali, Bearer, hanya GET; kegagalan sebagian dan retry; akun gagal; sesi berakhir saat request berjalan; sesi diganti; 401; staff dan anonymous tanpa request), `dashboard.architecture.test.js`. Mutation check: dengan context tetap, test pergantian sesi gagal.

## Batch 9c - APPROVED

Penyempurnaan Beranda Customer: keamanan context akun/run, state kartu, integritas angka, aksesibilitas, dan kerapian visual. Tidak ada endpoint, store global, library, atau Account Selector baru. Batch 9 secara keseluruhan belum disetujui.

### Keamanan context akun dan run
Dua bug nyata ditemukan dan diperbaiki, dengan test regresi:
| # | Expected | Actual (sebelum) | Perbaikan |
|---|---|---|---|
| 1 | Akun tanpa data akun/run menampilkan "belum ada akun" | `Beranda` runtuh ke ErrorBoundary: `buildPositions` dipanggil dengan `null` saat tidak ada akun | Kartu hanya dibentuk bila ada data; test B5 |
| 2 | Akun tanpa run aktif tidak "memuat" selamanya | `runId` null membuat kartu per-akun menunggu tanpa akhir | State `noRun`: "Belum ada run simulasi aktif." tanpa request per-akun |
| 3 | Hero dan label "Run aktif sejak" mengikuti run yang dipilih | memakai `activeRun` akun, jadi pergantian ke run arsip menampilkan label run aktif dengan angka run arsip | Hero dan kartu memakai run terpilih di workspace store (arsip: "diarsipkan, dimulai ...", "Run dimulai") |
| 4 | Menekan "Coba lagi" berulang tidak membuat request ganda | tombol tetap aktif selama retry berjalan (kartu menyimpan error sampai jawaban); dblClick mengirim dua request | tombol sibuk (`retrying`) dan satu retry per kartu pada satu waktu (join, bukan mulai ulang) |

Skenario yang dibuktikan di jsdom (dua akun dan beberapa run lewat MSW, konteks diganti dengan aksi workspace store yang sah): B1 akun berubah saat jawaban akun A masih di jalan (jawaban A tidak pernah tampil; request baru memakai `accountId` dan run B; tidak ada kombinasi akun B dengan run lain), B2 run berubah (total, posisi, order, hero satu run; bolak-balik), B3 error saat konteks berubah (error lama tidak tampil; retry yang dipegang dari render lama tetap meminta konteks sekarang), B4 sesi diganti (pilihan akun lama hilang), B5 tidak ada akun / tanpa run / akun gagal. Mutation check: dengan context dibuat tetap, enam test gagal. Di browser mode mock: pergantian run (`selectRun`) ke run 1 (arsip, `Rp10.005.091,00`, tanpa posisi) dan kembali ke run 2, tanpa tercampur.

### State
- Loading: judul tetap, status "Memuat …" aksesibel, `aria-busy`, tanpa angka; tinggi minimum mendekati kartu jadi (tinggi terukur: ekuitas 706 vs 705, order 392 vs 393, riset 350 vs 336) sehingga halaman tidak melompat.
- Error/empty di dalam kartu memakai `embedded` pada `LoadingState`/`ErrorState`/`EmptyState` (prop tambahan, default tidak berubah): tanpa panel kedua (sebelumnya kartu di dalam kartu) dan judul `h3`, sehingga outline heading tetap satu `h2` per kartu.
- Empty dibedakan: tidak ada data (kalimat per kartu), tidak ada akun, tidak ada run, gagal memuat (kalimat aman, kode rujukan, satu "Coba lagi"), kontrak belum ada (area grafik, enam statistik).
- Stale: `StaleNotice` dengan "Muat ulang". Keadaan ini dibuktikan di tingkat hook (gagal memuat ulang setelah data tampil: data tetap, `stale` true, hilang setelah baca berhasil) dan komponen. Belum dapat dipicu dari UI karena kartu sehat tidak punya kontrol refresh; tidak ditambahkan tombol di luar FigCraft maupun polling (DASH-19).

### Area grafik dan rentang
Area grafik dipertahankan sebagai status dengan ikon, judul "Riwayat harian indeks belum tersedia", dan satu kalimat, tinggi sama dengan grafik (200/254 px). Keempat rentang dimuat muted dan `disabled`, tanpa gaya aktif dan tanpa `aria-pressed`, dan grup menunjuk kalimat itu lewat `aria-describedby`. Tidak ada grafik dan data karangan.

### Integritas angka
`null` tidak pernah menjadi nol. Komposisi kas/saham hanya bila kedua bagian ada, tidak negatif, dan total positif (jika tidak: "belum tersedia"); tidak pernah di atas 100% atau di bawah 0%. Identitas kontrak dicek (`totalEquity` dan `netProfitLoss`): bila tidak cocok, komposisi tidak ditampilkan dan ada catatan, angka tetap apa adanya (DASH-20). Perubahan dan persen indeks memakai aritmetika bilangan bulat dua desimal (sebelumnya float) dan hanya bila kedua level positif (DASH-21). Harga holding yang lama ditandai "Harga lama, per <waktu>" dari `isStale` dan `priceAsOf` kontrak. Catatan tabel kini "harga terakhir yang tersedia" (sebelumnya "harga penutupan terakhir", yang tidak dijanjikan kontrak). Label modal tetap "Modal bersih run" (DASH-13).

### Aksesibilitas dan responsif
Tabel posisi dibungkus region fokus-able bernama (dapat digeser dengan keyboard); tautan riset diberi tinggi sentuh 44 px (ditemukan 22 px di 768 px dan diperbaiki); tombol "Coba lagi" dapat dicapai dengan Tab dan dijalankan dengan Enter (test); kartu `aria-busy`; heading terjaga. Terukur di browser mock: tanpa overflow horizontal di 320, 390, 768, 1280, 1455 px; target sentuh ≥ 44 px di 390 dan 320 px. NOT TESTED: screen reader sungguhan, kontras otomatis untuk seluruh halaman (hanya pasangan token yang sudah diuji), WCAG penuh.

### Perbandingan visual dengan s14
Struktur, urutan, jarak, tipografi, warna, radius, dan ilustrasi 9a/9b tidak diubah. Perbedaan yang diketahui: area grafik dan enam statistik (kontrak), dua baris ringkasan run (DASH-13), rentang grafik tanpa gaya aktif (dulu "1 bln" tampak aktif), sapaan tanpa nama, kotak akun tanpa chevron, strip Pantauan kerangka. Tinggi kartu mengikuti isi (±18 px dari prototype pada baris 1). Tidak ada perbandingan piksel otomatis.

### Pengujian
Baru: `dashboardContext.integration.test.jsx` (13 test), tambahan di `dashboardModel.test.js` (split, identitas, indeks eksak, hero run), `DashboardPage.test.jsx` (state, heading, rentang, harga lama, region tabel, sentuh, retry), `StateViews.test.jsx` (embedded).

## Batch 9 Final Closeout - Batch 9 — APPROVED FOR FRONTEND SCOPE

Penutupan Batch 9 (Beranda Customer: 9a visual, 9b data layer, 9c hardening) untuk scope frontend. Integrasi backend tetap DEFERRED dan Batch 9 belum production-ready.

### Pemeriksaan 11 elemen "text clipping" di 320 px
Dari 9c: pengecekan `scrollWidth > clientWidth` pada elemen berteks di `main` menemukan 11 elemen. Diperiksa ulang di browser mode mock (320 px, login `raka_demo`):
| Pertanyaan | Hasil |
|---|---|
| Berapa elemen yang cocok | 11 (direproduksi) |
| Berapa yang `sr-only` | **11 dari 11** (teks pembaca layar berukuran 1 px yang memang dipotong): false positive |
| Clipping nyata pada elemen berteks | **0** |

Pemeriksaan kedua yang lebih ketat (teks tampak yang melewati tepi viewport atau terpotong induk beroverflow, tabel yang bergulir dikecualikan) menemukan **satu masalah nyata yang tidak berupa clipping**: angka "Rp10.494.128,00" di kartu ekuitas lebih lebar daripada kartunya di 320 px (ujung kanan 307 px, kartu berakhir di 289 px, dan dokumen 2 px lebih lebar dari viewport sehingga ada scroll horizontal). Catatan 9a/9b "tanpa overflow di 320 px" membandingkan dengan `innerWidth` (320), bukan lebar klien tanpa scrollbar (305), jadi tidak menangkapnya.

Perbaikan minimal: satu langkah ukuran huruf lagi di bawah 360 px pada angka itu (`max-[359px]:text-[22px] max-[359px]:leading-8`); ukuran 9a tetap untuk 360 px ke atas. Hasil di browser (320 px): ukuran 22 px, ujung kanan angka 249 px (kartu 289 px), lebar dokumen sama dengan viewport (305), tidak ada teks di luar viewport selain tabel posisi yang memang bergulir; di 390 px ukuran dan lebar tidak berubah dari sebelumnya.

Catatan yang menyertai: tabel posisi memakai `whitespace-nowrap` (perbaikan tampilan setelah 9c; tidak ada header atau sel yang membungkus, tabel bergulir di dalam kartu).

### Status
- Batch 8: selesai untuk scope frontend (tidak berubah).
- Batch 9a, 9b, 9c: APPROVED. **Batch 9: APPROVED FOR FRONTEND SCOPE.**
- Integrasi backend: DEFERRED. Backend nyata tidak diuji; tidak ada klaim cookie atau kontrak yang terbukti.
- Tetap terbuka (lihat `docs/backend-dependencies.md`): DASH-06, DASH-07, DASH-10, DASH-11, DASH-12, DASH-18, serta keputusan frontend DASH-13, 15, 16, 17, 20, 21 yang perlu konfirmasi backend.
- Belum diuji: screen reader sungguhan, kontras otomatis seluruh halaman, WCAG penuh.
